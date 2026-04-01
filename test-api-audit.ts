async function testApiUpdate() {
  const email = 'admin@example.com';
  const password = 'admin123';
  
  try {
    // Login to get token
    const loginRes = await fetch('http://localhost:5566/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const loginData = await loginRes.json() as any;
    const token = loginData.token;
    console.log("Logged in");

    // Update task 1
    const updateRes = await fetch('http://localhost:5566/api/tasks/1', {
      method: 'PUT',
      headers: { 
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}` 
      },
      body: JSON.stringify({ priority: 'Low' })
    });
    console.log("Task updated:", updateRes.status);

    // Wait a bit
    await new Promise(r => setTimeout(r, 1000));

    // Check audit logs via API
    const auditRes = await fetch('http://localhost:5566/api/audit', {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const auditData = await auditRes.json() as any;
    const newestLog = auditData.data[0];
    console.log("Newest Audit Log:", newestLog);

  } catch (err: any) {
    console.error("Error:", err.message);
  }
}

testApiUpdate();
