export function getGreeting() {
  const hour = new Date().getHours();
  const day = new Date().getDay(); // 0 = Sunday, 6 = Saturday

  // Weekend greetings
  if (day === 0 || day === 6) {
    return "working on the weekend!";
  }

  // Time-based greetings
  if (hour >= 5 && hour < 12) {
    return "good morning";
  } else if (hour >= 12 && hour < 17) {
    return "good afternoon";
  } else if (hour >= 17 && hour < 22) {
    return "good evening";
  }

  // Other friendly greetings (random selection for variety)
  const generalGreetings = [
    "back at it!",
    "great to see you",
    "let's create something great",
    "ready to make magic?",
    "welcome back",
  ];

  return generalGreetings[Math.floor(Math.random() * generalGreetings.length)];
}
