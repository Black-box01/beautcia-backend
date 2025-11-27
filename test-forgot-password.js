const fetch = require('node-fetch').default;

async function testForgotPassword() {
  try {
    console.log('Testing forgot password with email: onyevid@gmail.com');
    
    const response = await fetch('http://localhost:3001/auth/forgot-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: 'onyevid@gmail.com'
      })
    });
    
    console.log('Response status:', response.status);
    
    const text = await response.text();
    console.log('Response body:', text);
    
    if (response.ok) {
      console.log('Forgot password request successful');
    } else {
      console.log('Forgot password request failed');
    }
  } catch (error) {
    console.error('Error testing forgot password:', error);
  }
}

testForgotPassword();