// Test script to verify work hours functionality
const testWorkHours = {
  "Monday": {"open": "09:00", "close": "17:00"},
  "Tuesday": {"open": "09:00", "close": "17:00"},
  "Wednesday": {"open": "09:00", "close": "17:00"},
  "Thursday": {"open": "09:00", "close": "17:00"},
  "Friday": {"open": "09:00", "close": "17:00"},
  "Saturday": {"open": "10:00", "close": "16:00"},
  "Sunday": {"open": "10:00", "close": "16:00"}
};

console.log('Test work hours object:', JSON.stringify(testWorkHours, null, 2));

// Test parsing
try {
  const jsonString = JSON.stringify(testWorkHours);
  console.log('Serialized work hours:', jsonString);
  
  const parsedWorkHours = JSON.parse(jsonString);
  console.log('Parsed work hours:', JSON.stringify(parsedWorkHours, null, 2));
  
  console.log('Test passed!');
} catch (error) {
  console.error('Test failed:', error);
}