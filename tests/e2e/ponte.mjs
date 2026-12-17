/* Liga 127.0.0.1:4200 -> web:80 e 127.0.0.1:5080 -> api:5080 dentro do
   container. Sem isto a app abre em http://web/, que nao e contexto seguro:
   crypto.randomUUID nao existe e o Angular rebenta no arranque -- um erro do
   meu laboratorio, nao do produto. O CI usa localhost, e e isso que imito. */
import net from 'node:net';
const ponte = (porta, alvoHost, alvoPorta) =>
  net.createServer((c) => {
    const s = net.connect(alvoPorta, alvoHost);
    c.pipe(s); s.pipe(c);
    c.on('error', () => s.destroy()); s.on('error', () => c.destroy());
  }).listen(porta, '127.0.0.1');
ponte(4200, 'web', 80);
ponte(5080, 'api', 5080);
