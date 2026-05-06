const fs = require('fs');
let code = fs.readFileSync('app.js', 'utf8');

// 1. Remove the dirt-samples override
code = code.replace(/if\s*\(typeof window\.samples === 'function'\)\s*\{\s*await window\.samples\('github:tidalcycles\/dirt-samples'\);\s*\}/g, '');

// 2. Remove the faulty Monkey Patch
code = code.replace(/\/\/ 2\. Intercept \.s and \.sound[\s\S]*?(?=\/\/ 3\. Add pass-through)/, '');

fs.writeFileSync('app.js', code);
