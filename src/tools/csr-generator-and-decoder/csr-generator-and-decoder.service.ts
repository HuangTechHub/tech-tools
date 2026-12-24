import forge from 'node-forge';

export interface DecodedCsrSubjectField {
  shortName: string
  name: string
  value: string
}

export interface DecodedCsr {
  subject: string
  subjectFields: DecodedCsrSubjectField[]
  sans: string[]
  keyAlgorithm: string
  keyBits: number | null
  signatureAlgorithm: string
  signatureValid: boolean
  sha256Fingerprint: string
  publicKeyPem: string
}

export interface CsrGenerationInput {
  commonName: string
  organization?: string
  organizationalUnit?: string
  locality?: string
  state?: string
  country?: string
  email?: string
  sans?: string[]
  keyBits: 2048 | 4096
}

export interface GeneratedCsrResult {
  csrPem: string
  privateKeyPem: string
  publicKeyPem: string
}

const IPV4_REGEX = /^(?:\d{1,3}\.){3}\d{1,3}$/;

function formatHexColon(hex: string): string {
  return hex.toUpperCase().match(/.{1,2}/g)?.join(':') ?? hex.toUpperCase();
}

export function decodeCsr(rawPem: string): DecodedCsr {
  const pem = rawPem.trim();
  if (!pem) {
    throw new Error('CSR PEM is empty.');
  }

  const csr = forge.pki.certificationRequestFromPem(pem) as any;

  const subjectFields: DecodedCsrSubjectField[] = (csr.subject?.attributes ?? []).map((attr: any) => ({
    shortName: attr.shortName || attr.name || attr.type || 'Unknown',
    name: attr.name || attr.shortName || attr.type || 'Unknown',
    value: String(attr.value ?? ''),
  }));

  const subject = subjectFields.map(f => `${f.shortName}=${f.value}`).join(', ');

  const sans: string[] = [];
  const extReq = csr.getAttribute?.({ name: 'extensionRequest' });
  if (extReq && Array.isArray(extReq.extensions)) {
    const sanExt = extReq.extensions.find((e: any) => e.name === 'subjectAltName');
    if (sanExt && Array.isArray(sanExt.altNames)) {
      for (const alt of sanExt.altNames) {
        if (alt.type === 2) {
          sans.push(`DNS:${alt.value}`);
        }
        else if (alt.type === 7) {
          sans.push(`IP:${alt.ip || alt.value}`);
        }
        else if (alt.type === 1) {
          sans.push(`email:${alt.value}`);
        }
        else if (alt.type === 6) {
          sans.push(`URI:${alt.value}`);
        }
        else if (alt.value) {
          sans.push(String(alt.value));
        }
      }
    }
  }

  const pubKey = csr.publicKey as any;
  let keyAlgorithm = 'Unknown';
  let keyBits: number | null = null;
  if (pubKey && pubKey.n && typeof pubKey.n.bitLength === 'function') {
    keyAlgorithm = 'RSA';
    keyBits = pubKey.n.bitLength();
  }

  const sigOid: string = csr.signatureOid ?? '';
  const signatureAlgorithm = (forge.pki.oids as Record<string, string>)[sigOid] ?? (sigOid || 'Unknown');

  let signatureValid = false;
  try {
    signatureValid = Boolean(csr.verify());
  }
  catch {
    signatureValid = false;
  }

  const derBytes = forge.asn1.toDer(forge.pki.certificationRequestToAsn1(csr)).getBytes();
  const sha256Hex = forge.md.sha256.create().update(derBytes).digest().toHex();
  const publicKeyPem = forge.pki.publicKeyToPem(pubKey).trim();

  return {
    subject,
    subjectFields,
    sans,
    keyAlgorithm,
    keyBits,
    signatureAlgorithm,
    signatureValid,
    sha256Fingerprint: formatHexColon(sha256Hex),
    publicKeyPem,
  };
}

function arrayBufferToBinaryString(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

async function generateRsaKeyPairForForge(bits: 2048 | 4096): Promise<{
  publicKey: forge.pki.rsa.PublicKey
  privateKey: forge.pki.rsa.PrivateKey
}> {
  const hasSubtle = typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.subtle?.generateKey === 'function';
  if (hasSubtle) {
    try {
      const kp = await globalThis.crypto.subtle.generateKey(
        {
          name: 'RSASSA-PKCS1-v1_5',
          modulusLength: bits,
          publicExponent: new Uint8Array([1, 0, 1]),
          hash: 'SHA-256',
        },
        true,
        ['sign', 'verify'],
      );
      const [pkcs8Buf, spkiBuf] = await Promise.all([
        globalThis.crypto.subtle.exportKey('pkcs8', kp.privateKey),
        globalThis.crypto.subtle.exportKey('spki', kp.publicKey),
      ]);
      const pkcs8Asn1 = forge.asn1.fromDer(forge.util.createBuffer(arrayBufferToBinaryString(pkcs8Buf)));
      const rsaPrivAsn1 = forge.pki.unwrapRsaPrivateKey(pkcs8Asn1);
      const privateKey = forge.pki.privateKeyFromAsn1(rsaPrivAsn1) as forge.pki.rsa.PrivateKey;

      const spkiAsn1 = forge.asn1.fromDer(forge.util.createBuffer(arrayBufferToBinaryString(spkiBuf)));
      const publicKey = forge.pki.publicKeyFromAsn1(spkiAsn1) as forge.pki.rsa.PublicKey;

      return { publicKey, privateKey };
    }
    catch {
      // Fall through to pure-JS node-forge generator
    }
  }

  return new Promise((resolve, reject) => {
    forge.pki.rsa.generateKeyPair({ bits, e: 0x10001 }, (err, keypair) => {
      if (err) {
        reject(err);
      }
      else {
        resolve(keypair);
      }
    });
  });
}

export async function generateCsr(input: CsrGenerationInput): Promise<GeneratedCsrResult> {
  const cn = input.commonName.trim();
  if (!cn) {
    throw new Error('Common Name (CN) is required.');
  }
  if (input.country && input.country.trim().length > 0 && !/^[a-zA-Z]{2}$/.test(input.country.trim())) {
    throw new Error('Country (C) must be a 2-letter ISO code (e.g. US, GB, FR).');
  }

  const { publicKey, privateKey } = await generateRsaKeyPairForForge(input.keyBits);
  const csr = forge.pki.createCertificationRequest();
  csr.publicKey = publicKey;

  const subjectAttrs: Array<{ name: string; value: string }> = [
    { name: 'commonName', value: cn },
  ];
  if (input.organization?.trim()) {
    subjectAttrs.push({ name: 'organizationName', value: input.organization.trim() });
  }
  if (input.organizationalUnit?.trim()) {
    subjectAttrs.push({ name: 'organizationalUnitName', value: input.organizationalUnit.trim() });
  }
  if (input.locality?.trim()) {
    subjectAttrs.push({ name: 'localityName', value: input.locality.trim() });
  }
  if (input.state?.trim()) {
    subjectAttrs.push({ name: 'stateOrProvinceName', value: input.state.trim() });
  }
  if (input.country?.trim()) {
    subjectAttrs.push({ name: 'countryName', value: input.country.trim().toUpperCase() });
  }
  if (input.email?.trim()) {
    subjectAttrs.push({ name: 'emailAddress', value: input.email.trim() });
  }

  csr.setSubject(subjectAttrs);

  const rawSans = (input.sans ?? []).map(s => s.trim()).filter(Boolean);
  if (rawSans.length > 0) {
    const altNames = rawSans.map((entry) => {
      const cleaned = entry.replace(/^(DNS|IP|URI|email):/i, '').trim();
      if (IPV4_REGEX.test(cleaned)) {
        return { type: 7, ip: cleaned };
      }
      return { type: 2, value: cleaned };
    });

    csr.setAttributes([
      {
        name: 'extensionRequest',
        extensions: [
          {
            name: 'subjectAltName',
            altNames,
          },
        ],
      },
    ]);
  }

  csr.sign(privateKey, forge.md.sha256.create());

  return {
    csrPem: forge.pki.certificationRequestToPem(csr).trim(),
    privateKeyPem: forge.pki.privateKeyToPem(privateKey).trim(),
    publicKeyPem: forge.pki.publicKeyToPem(publicKey).trim(),
  };
}
