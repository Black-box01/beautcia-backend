// Test script to verify the register endpoint
const https = require('https');

async function testRegisterEndpoint() {
  // Generate a unique email for testing
  const timestamp = Date.now();
  const testEmail = `testuser${timestamp}@example.com`;
  
  const postData = JSON.stringify({
    email: testEmail,
    password: 'TestPassword123!',
    name: 'Test User',
    role: 'client'
  });

  const options = {
    hostname: 'beautcia-backend-m992vjzl2-blackbox01s-projects.vercel.app',
    port: 443,
    path: '/auth/register',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(postData)
    }
  };

  return new Promise((resolve, reject) => {
    const req = https.request(options, (res) => {
      let data = '';
      
      res.on('data', (chunk) => {
        data += chunk;
      });
      
      res.on('end', () => {
        console.log(`Testing registration with email: ${testEmail}`);
        console.log(`Status Code: ${res.statusCode}`);
        console.log(`Response Headers:`, res.headers);
        console.log(`Response Body: ${data}`);
        
        try {
          const response = JSON.parse(data);
          console.log('Parsed Response:', response);
          resolve(response);
        } catch (error) {
          console.error('Failed to parse JSON response:', error);
          resolve(data);
        }
      });
    });
    
    req.on('error', (error) => {
      console.error('Request Error:', error);
      reject(error);
    });
    
    req.write(postData);
    req.end();
  });
}

testRegisterEndpoint()
  .then(response => {
    console.log('Registration test completed');
  })
  .catch(error => {
    console.error('Registration test failed:', error);
  });