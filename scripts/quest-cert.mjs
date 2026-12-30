import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { isIPv4 } from 'node:net'
import { networkInterfaces } from 'node:os'
import { join } from 'node:path'
import { X509Certificate } from 'node:crypto'

const selected = process.argv.slice(2)
if (selected.some(ip => !isIPv4(ip))) throw Error('参数应为联调电脑的局域网 IPv4 地址')
const addresses = selected.length ? selected : Object.entries(networkInterfaces())
  .filter(([name]) => !/^(?:utun|docker|bridge|veth|awdl|llw)/.test(name))
  .flatMap(([, addrs]) => addrs ?? [])
  .filter(a => !a.internal && a.family === 'IPv4' && /^(?:192\.168\.|10\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(a.address))
  .map(a => a.address)
const hosts = Array.from(new Set(['127.0.0.1', ...addresses]))
const folder = '.cert'
const outputs = ['lan-key.pem','lan.pem','lan-root.pem']
if (outputs.some(file => existsSync(join(folder,file)))) {
  console.error('已有本地证书，未做覆盖。需要换地址时请先备份并移走 .cert/lan*.pem。')
  process.exit(1)
}
process.umask(0o077)
mkdirSync(folder,{recursive:true, mode:0o700})
const scratch = mkdtempSync(join(folder,'issue-'))
const openssl = args => execFileSync('openssl',args,{cwd:scratch,stdio:['ignore','pipe','pipe']})
try {
  const alt = ['DNS:localhost',...hosts.map(ip=>'IP:'+ip)].join(',')
  writeFileSync(join(scratch,'setup.cnf'), [
    '[req]','distinguished_name=dn','prompt=no','[dn]','CN=Atelier local M1',
    '[issuer]','basicConstraints=critical,CA:TRUE,pathlen:0','keyUsage=critical,keyCertSign,cRLSign',
    'subjectKeyIdentifier=hash',
    '[server]','basicConstraints=critical,CA:FALSE','keyUsage=critical,digitalSignature,keyEncipherment',
    'extendedKeyUsage=serverAuth','subjectAltName='+alt,'subjectKeyIdentifier=hash',
    'authorityKeyIdentifier=keyid,issuer','',
  ].join('\n'))
  openssl(['req','-new','-newkey','rsa:2048','-nodes','-x509','-days','91','-sha256',
    '-keyout','issuer-key.pem','-out','lan-root.pem','-config','setup.cnf','-extensions','issuer'])
  openssl(['req','-new','-newkey','rsa:2048','-nodes','-sha256','-keyout','lan-key.pem',
    '-out','request.csr','-config','setup.cnf','-subj','/CN=localhost'])
  openssl(['x509','-req','-in','request.csr','-CA','lan-root.pem','-CAkey','issuer-key.pem',
    '-CAcreateserial','-out','lan.pem','-days','90','-sha256','-extfile','setup.cnf','-extensions','server'])
  openssl(['verify','-CAfile','lan-root.pem','lan.pem'])
  const certificate = new X509Certificate(openssl(['x509','-in','lan.pem']))
  if (hosts.some(ip => !certificate.checkIP(ip))) throw Error('证书地址不匹配')
  for (const file of outputs) copyFileSync(join(scratch,file),join(folder,file))
  console.log('已生成仅供本地联调的证书，有效至',certificate.validTo)
  console.log('未修改系统或头显信任。仅在客户端已信任 .cert/lan-root.pem 时使用。')
  for (const ip of hosts) console.log('https://'+ip+':5174/')
} finally {
  // The issuer private key is temporary. Keep only the public CA certificate,
  // the server leaf and its private key in the ignored, local-only folder.
  rmSync(scratch,{recursive:true,force:true})
}
