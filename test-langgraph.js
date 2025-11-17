/**
 * Test Script for LangGraph Agent
 * 
 * This script tests the LangGraph agent directly without the web interface.
 * 
 * Usage:
 * 1. Make sure OPENAI_API_KEY is set in .env.local
 * 2. Run: node test-langgraph.js
 */

// Load environment variables from .env.local
import { config } from 'dotenv';
import { resolve } from 'path';
config({ path: resolve(process.cwd(), '.env.local') });

import { runSimpleChat } from './src/lib/agents/simple-graph.js';

async function testLangGraph() {
  console.log('🧪 Testing LangGraph Agent Setup\n');
  console.log('='.repeat(50));

  // Check if OpenAI API key is configured
  if (!process.env.OPENAI_API_KEY) {
    console.error('❌ Error: OPENAI_API_KEY not found in .env.local');
    console.log('\nPlease add your OpenAI API key to .env.local:');
    console.log('OPENAI_API_KEY=sk-proj-your-key-here\n');
    process.exit(1);
  }

  console.log('✅ OpenAI API key found');
  console.log('🚀 Running LangGraph workflow...\n');

  try {
    // Test message
    const testMessage = "Hello! Can you help me create a marketing campaign?";
    console.log(`📝 User Message: "${testMessage}"\n`);

    // Run the graph
    const result = await runSimpleChat(testMessage);

    // Display results
    console.log('📊 Result:');
    console.log('='.repeat(50));
    
    // Find the AI's response
    const aiMessages = result.messages.filter(msg => msg._getType() === 'ai');
    const response = aiMessages[aiMessages.length - 1];

    console.log(`\n🤖 Blot AI Response:\n`);
    console.log(response.content);
    console.log('\n' + '='.repeat(50));
    
    // Display metadata
    console.log('\n📈 Workflow Metadata:');
    console.log(`  - Current Step: ${result.currentStep}`);
    console.log(`  - Total Messages: ${result.messages.length}`);
    console.log(`  - Intent: ${result.intent || 'Not extracted yet'}`);
    
    console.log('\n✅ Test completed successfully!');
    console.log('\n💡 Next step: Start your dev server (npm run dev) and test at /chat');
    
  } catch (error) {
    console.error('\n❌ Test failed:');
    console.error(error.message);
    console.error('\nStack trace:');
    console.error(error.stack);
    process.exit(1);
  }
}

// Run the test
testLangGraph();

