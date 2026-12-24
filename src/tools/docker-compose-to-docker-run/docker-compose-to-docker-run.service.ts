import YAML from 'yaml';

export interface DockerRunServiceResult {
  serviceName: string
  command: string
  notes: string[]
}

export interface ComposeConvertOptions {
  multiline?: boolean
  detached?: boolean
}

export const SAMPLE_DOCKER_COMPOSE = `services:
  tech-tools:
    container_name: tech-tools
    image: ghcr.io/huangtechhub/tech-tools:latest
    restart: unless-stopped
    ports:
      - "8080:80"
    environment:
      TZ: America/New_York
      NODE_ENV: production
    volumes:
      - ./nginx.conf:/etc/nginx/conf.d/default.conf:ro
    networks:
      - web
    mem_limit: 512m
    labels:
      traefik.enable: "true"
      traefik.http.routers.tech-tools.rule: Host(\`tech-tools.example.com\`)`;

function shellQuote(value: string): string {
  if (/^[a-zA-Z0-9._/:@=-]+$/.test(value)) {
    return value;
  }
  return `'${value.replace(/'/g, '\'\\\'\'')}'`;
}

function normalizeStringArray(val: unknown): string[] {
  if (!val) {
    return [];
  }
  if (Array.isArray(val)) {
    return val.map(v => String(v));
  }
  return [String(val)];
}

function normalizeKeyValueList(val: unknown): string[] {
  if (!val) {
    return [];
  }
  if (Array.isArray(val)) {
    return val.map(v => String(v));
  }
  if (typeof val === 'object') {
    return Object.entries(val as Record<string, unknown>).map(([k, v]) =>
      v === null || v === undefined ? k : `${k}=${String(v)}`,
    );
  }
  return [];
}

function formatPortEntry(entry: unknown): string | null {
  if (typeof entry === 'string' || typeof entry === 'number') {
    return String(entry);
  }
  if (entry && typeof entry === 'object') {
    const p = entry as Record<string, unknown>;
    const hostIp = p.host_ip ? `${p.host_ip}:` : '';
    const pub = p.published ? `${p.published}:` : '';
    const target = p.target ?? '';
    const proto = p.protocol && p.protocol !== 'tcp' ? `/${p.protocol}` : '';
    return target ? `${hostIp}${pub}${target}${proto}` : null;
  }
  return null;
}

function formatVolumeEntry(entry: unknown): string | null {
  if (typeof entry === 'string') {
    return entry;
  }
  if (entry && typeof entry === 'object') {
    const v = entry as Record<string, unknown>;
    if (!v.target) {
      return null;
    }
    const base = v.source ? `${v.source}:${v.target}` : String(v.target);
    return v.read_only ? `${base}:ro` : base;
  }
  return null;
}

function convertSingleService(
  serviceName: string,
  svc: Record<string, unknown>,
  options: ComposeConvertOptions,
): DockerRunServiceResult {
  const flags: string[] = [];
  const notes: string[] = [];

  if (options.detached !== false) {
    flags.push('-d');
  }
  if (svc.stdin_open) {
    flags.push('-i');
  }
  if (svc.tty) {
    flags.push('-t');
  }
  if (svc.privileged) {
    flags.push('--privileged');
  }
  if (svc.init) {
    flags.push('--init');
  }
  if (svc.read_only) {
    flags.push('--read-only');
  }

  if (svc.container_name) {
    flags.push(`--name ${shellQuote(String(svc.container_name))}`);
  }
  if (svc.hostname) {
    flags.push(`--hostname ${shellQuote(String(svc.hostname))}`);
  }
  if (svc.restart) {
    flags.push(`--restart ${shellQuote(String(svc.restart))}`);
  }
  if (svc.user) {
    flags.push(`-u ${shellQuote(String(svc.user))}`);
  }
  if (svc.working_dir) {
    flags.push(`-w ${shellQuote(String(svc.working_dir))}`);
  }
  if (svc.network_mode) {
    flags.push(`--network ${shellQuote(String(svc.network_mode))}`);
  }
  else if (svc.networks) {
    const nets = Array.isArray(svc.networks)
      ? svc.networks.map(String)
      : (typeof svc.networks === 'object' ? Object.keys(svc.networks as Record<string, unknown>) : []);
    if (nets.length > 0) {
      flags.push(`--network ${shellQuote(nets[0])}`);
      if (nets.length > 1) {
        notes.push(`Multiple networks (${nets.join(', ')}) — docker run only accepts one --network; attach others with "docker network connect".`);
      }
    }
  }

  if (Array.isArray(svc.ports)) {
    for (const p of svc.ports) {
      const formatted = formatPortEntry(p);
      if (formatted) {
        flags.push(`-p ${shellQuote(formatted)}`);
      }
    }
  }

  if (Array.isArray(svc.expose)) {
    for (const exp of svc.expose) {
      flags.push(`--expose ${shellQuote(String(exp))}`);
    }
  }

  for (const envEntry of normalizeKeyValueList(svc.environment)) {
    flags.push(`-e ${shellQuote(envEntry)}`);
  }

  for (const envFile of normalizeStringArray(svc.env_file)) {
    flags.push(`--env-file ${shellQuote(envFile)}`);
  }

  if (Array.isArray(svc.volumes)) {
    for (const vol of svc.volumes) {
      const formatted = formatVolumeEntry(vol);
      if (formatted) {
        flags.push(`-v ${shellQuote(formatted)}`);
      }
    }
  }

  for (const label of normalizeKeyValueList(svc.labels)) {
    flags.push(`-l ${shellQuote(label)}`);
  }

  for (const cap of normalizeStringArray(svc.cap_add)) {
    flags.push(`--cap-add ${shellQuote(cap)}`);
  }
  for (const cap of normalizeStringArray(svc.cap_drop)) {
    flags.push(`--cap-drop ${shellQuote(cap)}`);
  }
  for (const dev of normalizeStringArray(svc.devices)) {
    flags.push(`--device ${shellQuote(dev)}`);
  }
  for (const dns of normalizeStringArray(svc.dns)) {
    flags.push(`--dns ${shellQuote(dns)}`);
  }
  for (const host of normalizeStringArray(svc.extra_hosts)) {
    flags.push(`--add-host ${shellQuote(host)}`);
  }

  const deployLimits = (svc.deploy as any)?.resources?.limits;
  const memory = svc.mem_limit ?? deployLimits?.memory;
  if (memory) {
    flags.push(`--memory ${shellQuote(String(memory))}`);
  }
  const cpus = svc.cpus ?? deployLimits?.cpus;
  if (cpus) {
    flags.push(`--cpus ${shellQuote(String(cpus))}`);
  }
  if (svc.shm_size) {
    flags.push(`--shm-size ${shellQuote(String(svc.shm_size))}`);
  }

  if (svc.entrypoint) {
    const ep = Array.isArray(svc.entrypoint) ? svc.entrypoint.map(String).join(' ') : String(svc.entrypoint);
    flags.push(`--entrypoint ${shellQuote(ep)}`);
  }

  if (svc.depends_on) {
    notes.push('"depends_on" is Compose-specific and has no direct docker run flag.');
  }
  if (svc.build && !svc.image) {
    notes.push('"build" has no docker run equivalent — build the image first with "docker build".');
  }

  const image = svc.image ? shellQuote(String(svc.image)) : `<${serviceName}-image>`;
  let cmdSuffix = '';
  if (svc.command) {
    cmdSuffix = Array.isArray(svc.command)
      ? svc.command.map(c => shellQuote(String(c))).join(' ')
      : String(svc.command);
  }

  const imagePart = cmdSuffix ? `${image} ${cmdSuffix}` : image;
  const command = options.multiline !== false
    ? ['docker run', ...flags, imagePart].join(' \\\n  ')
    : ['docker run', ...flags, imagePart].join(' ');

  return {
    serviceName,
    command,
    notes,
  };
}

export function convertComposeToDockerRun(
  rawYaml: string,
  options: ComposeConvertOptions = {},
): DockerRunServiceResult[] {
  if (!rawYaml.trim()) {
    return [];
  }

  const doc = YAML.parse(rawYaml);
  if (!doc || typeof doc !== 'object') {
    throw new Error('Input must be a valid Docker Compose YAML object.');
  }

  const servicesObj = (doc as Record<string, unknown>).services ?? doc;
  if (!servicesObj || typeof servicesObj !== 'object' || Array.isArray(servicesObj)) {
    throw new Error('No "services" mapping found in Docker Compose YAML.');
  }

  const entries = Object.entries(servicesObj as Record<string, unknown>)
    .filter(([, v]) => v && typeof v === 'object' && !Array.isArray(v));

  if (entries.length === 0) {
    throw new Error('No valid services found in Docker Compose YAML.');
  }

  return entries.map(([name, svc]) =>
    convertSingleService(name, svc as Record<string, unknown>, options),
  );
}
