# AI Agent CLI Tool

A conversational AI Agent CLI that takes natural language instructions out of the terminal and executes them by using tools (executing commands, reading/writing files, and opening the browser).

Specifically designed to fulfill the requirements of cloning the Scaler Academy website with a header, hero section, and footer!

## Setup

1. Make sure you have Node > 18 installed.
2. Clone this folder.
3. Run `npm install` inside the project folder.
4. Add your Gemini API key to the `.env` file (`GEMINI_API_KEY=your-key-here`).

## Usage

1. Run the application:
```bash
node index.js
```
2. Talk to the agent:
```text
User > Clone the Scaler website with a header, hero section, and footer.
```

## How It Works

The agent loop leverages a strict `START -> THINK -> TOOL -> OBSERVE -> OUTPUT` loop to logically reason through problems. It breaks large requests (like creating a whole website) into individual steps:
- Generating `index.html` structure.
- Writing `styles.css`.
- Opening the generated result in the default browser.
