// Test script to verify the forgot password endpoint handles errors gracefully
const https = require('https');

async function testForgotPasswordEndpoint(email) {
  const postData = JSON.stringify({
    email: email
  });

  const options = {
    hostname: 'beautcia-backend.vercel.app',
    port: 443,
    path: '/auth/forgot-password',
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
        console.log(`Testing with email: ${email}`);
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

// Test with existing user
testForgotPasswordEndpoint('blackboxinfo01@gmail.com')
  .then(response => {
    console.log('Test with existing user completed');
    // Test with non-existent user
    return testForgotPasswordEndpoint('nonexistent@example.com');
  })
  .then(response => {
    console.log('Test with non-existent user completed');
    console.log('All tests completed successfully');
  })
  .catch(error => {
    console.error('Test failed:', error);
  });