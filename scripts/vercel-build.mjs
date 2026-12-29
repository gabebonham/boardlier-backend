import { execSync } from 'node:child_process';

const run = (command) => execSync(command, { stdio: 'inherit' });

// Um deploy de teste (preview) não pode mudar as tabelas de produção.
if (process.env.VERCEL_ENV === 'production') run('npx prisma migrate deploy');
else console.log('Preview: as migrations não foram aplicadas.');

run('npm run build');
