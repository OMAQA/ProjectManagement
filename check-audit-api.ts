import axios from 'axios';

async function checkApi() {
  const email = 'admin@example.com';
  const password = 'admin123';
  
  try {
    const loginRes = await fetch('http://localhost:5566/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const loginData = await loginRes.json() as any;
    const token = loginData.token;

    const auditRes = await fetch('http://localhost:5566/api/audit', {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const auditData = await auditRes.json() as any;
    console.log("Total Count:", auditData.total);
    console.log("Top 5 Results:");
    auditData.data.slice(0, 5).forEach((l: any) => {
      console.log(l.auditId, l.changedAt, l.fieldName, l.entityType);
    });

  } catch (err: any) {
    console.error("Error:", err.message);
  }
}

checkApi();
