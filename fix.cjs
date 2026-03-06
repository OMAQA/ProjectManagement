const fs = require('fs');
let c = fs.readFileSync('server/routes.ts', 'utf8');
c = c.replace(/\\n/g, '\n');
fs.writeFileSync('server/routes.ts', c);
