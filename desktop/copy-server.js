const fs = require('fs');
fs.rmSync('server', { recursive: true, force: true });
fs.cpSync('../server', 'server', { recursive: true });
