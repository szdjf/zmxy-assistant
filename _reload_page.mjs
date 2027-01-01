const list = await (await fetch('http://127.0.0.1:9337/json/list')).json();
const page = list.find(t => t.type === 'page');
const pw = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => { pw.onopen = r; });
pw.send(JSON.stringify({ id: 1, method: 'Page.navigate', params: { url: 'https://www.4399.com/flash/210650.htm' } }));
await new Promise(r => setTimeout(r, 15000));
console.log('PAGE_RELOADED');
pw.close();
process.exit(0);
