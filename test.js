const http = require('http');

function req(opt, body) {
  return new Promise((res, rej) => {
    const r = http.request(opt, s => {
      let d = '';
      s.on('data', c => d += c);
      s.on('end', () => { try { res(JSON.parse(d)); } catch { res(d); } });
    });
    r.on('error', rej);
    if (body) r.write(body);
    r.end();
  });
}

async function test() {
  const l = await req(
    { hostname: 'localhost', port: 3000, path: '/api/v1/auth/login', method: 'POST', headers: { 'Content-Type': 'application/json' } },
    JSON.stringify({ email: 'admin@dentalcrm.com', password: 'Admin@123456' })
  );
  const tk = l.data?.accessToken;
  const cl = '00000000-0000-0000-0000-000000000001';
  const clinicId = '4646e45b-0f08-4521-bff2-09489167805f';
  console.log('TOKEN:', tk ? 'OK' : 'YOQ');
  const users = await req({
    hostname: 'localhost', port: 3000,
    path: '/api/v1/users?clinicId=' + clinicId + '&limit=50',
    method: 'GET',
    headers: { 'Authorization': 'Bearer ' + tk, 'X-Clinic-ID': cl }
  });
  console.log('STATUS:', users.statusCode || 'OK');
  console.log('MESSAGE:', users.message);
  console.log('USERS:', JSON.stringify((users.data?.data || []).map(u => ({
    name: u.firstName + ' ' + u.lastName,
    role: u.role
  }))));
}

test().catch(e => console.log('ERROR:', e.message));
