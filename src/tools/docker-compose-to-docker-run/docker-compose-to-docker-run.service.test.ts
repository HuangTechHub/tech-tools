import { describe, expect, it } from 'vitest';
import {
  SAMPLE_DOCKER_COMPOSE,
  convertComposeToDockerRun,
} from './docker-compose-to-docker-run.service';

describe('docker-compose-to-docker-run', () => {
  it('converts sample compose service into a valid docker run command', () => {
    const res = convertComposeToDockerRun(SAMPLE_DOCKER_COMPOSE, { multiline: false, detached: true });
    expect(res).toHaveLength(1);
    const cmd = res[0].command;
    expect(cmd).toContain('docker run -d');
    expect(cmd).toContain('--name tech-tools');
    expect(cmd).toContain('--restart unless-stopped');
    expect(cmd).toContain('-p 8080:80');
    expect(cmd).toContain('-e TZ=America/New_York');
    expect(cmd).toContain('--network web');
    expect(cmd).toContain('--memory 512m');
    expect(cmd).toContain('ghcr.io/huangtechhub/tech-tools:latest');
  });

  it('notes compose-only options like depends_on and multiple networks', () => {
    const yaml = `
services:
  app:
    image: nginx:alpine
    depends_on: [db]
    networks: [frontend, backend]
    command: ["nginx", "-g", "daemon off;"]
`;
    const res = convertComposeToDockerRun(yaml);
    expect(res[0].notes.length).toBe(2);
    expect(res[0].command).toContain('nginx:alpine nginx -g \'daemon off;\'');
  });
});
