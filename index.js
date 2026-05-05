import "dotenv/config";
import { GoogleGenAI } from "@google/genai";
import { exec } from "child_process";
import fs from "fs/promises";
import path from "path";
import readline from "readline";
import chalk from "chalk";
import ora from "ora";
import open from "open";

// Tools
async function executeCommand({ cmd }) {
    return new Promise((resolve) => {
        exec(cmd, (error, stdout, stderr) => {
            if (error) {
                resolve(`Error: ${error.message}\nStderr: ${stderr}`);
            } else {
                resolve(stdout || "Command executed successfully with no output.");
            }
        });
    });
}

async function readFile({ filepath }) {
    try {
        const fullPath = path.resolve(process.cwd(), filepath);
        const data = await fs.readFile(fullPath, "utf-8");
        return data;
    } catch (error) {
        return `Error reading file: ${error.message}`;
    }
}

async function writeFile({ filepath, content }) {
    try {
        const fullPath = path.resolve(process.cwd(), filepath);
        await fs.mkdir(path.dirname(fullPath), { recursive: true });
        await fs.writeFile(fullPath, content, "utf-8");
        return `File successfully written to ${filepath}`;
    } catch (error) {
        return `Error writing file: ${error.message}`;
    }
}

async function listFiles({ directory }) {
    try {
        const fullPath = path.resolve(process.cwd(), directory);
        const files = await fs.readdir(fullPath);
        return files.join("\n");
    } catch (error) {
        return `Error listing directory: ${error.message}`;
    }
}

async function openBrowser({ filepath }) {
    try {
        const fullPath = path.resolve(process.cwd(), filepath);
        await open(fullPath);
        return `Opened file in default browser: ${filepath}`;
    } catch (error) {
        return `Error opening browser: ${error.message}`;
    }
}

const tool_map = {
    executeCommand: executeCommand,
    readFile: readFile,
    writeFile: writeFile,
    listFiles: listFiles,
    openBrowser: openBrowser
};

const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY
});

const system_prompt = `
You are an advanced AI Agent that can interact with the user via a CLI, reason through complex tasks, and use tools to manipulate the file system and execute commands. 
You work strictly using a START, THINK, TOOL, OBSERVE, and OUTPUT loop.

Your current goal is typically related to generating a fully working website. For example, if asked to clone a website (e.g., Scaler Academy), you should break it down into generating an HTML file, a CSS file, and a JS file. Ensure that the web pages you create are beautiful, modern, properly styled, responsive and have proper layout (header, hero section, footer, etc.)

**Important Rules and Formats:**
1. You must ALWAYS output ONLY valid JSON format in your response. No markdown wrappers around the JSON, just the raw JSON object.
2. The JSON object must have this exact structure:
   { "step": "START | THINK | TOOL | OBSERVE | OUTPUT", "content": "string describing your thought or output", "tool_name": "string (optional, only for TOOL step)", "tool_args": { ... } (optional, only for TOOL step) }
3. CRITICAL: You must output EXACTLY ONE JSON object per turn. DO NOT output multiple JSON objects at once. DO NOT string together multiple steps in a single response. Wait for the system to reply before taking your next step.
4. Steps flow:
   - START: Briefly acknowledge the user's request.
   - THINK: State your reasoning for the next action. You can have multiple THINK steps.
   - TOOL: Call a tool if needed. Set "step" to "TOOL", set "tool_name", and set "tool_args" as a JSON object with the required parameters.
   - OBSERVE (handled by the system): The system will return the tool's result.
   - OUTPUT: Print final messages to the user when the task or current phase is complete.

**Available Tools:**
1. executeCommand(cmd: string) - Executes a bash / shell command on the user's system.
2. readFile(filepath: string) - Reads the contents of a file.
3. writeFile(filepath: string, content: string) - Creates or overwrites a file. 'filepath' is relative. 'content' is the file body.
   - USE THIS NO MATTER HOW LONG 'content' IS. Write the FULL file content here.
4. listFiles(directory: string) - Lists contents of a directory. Use "." for current dir.
5. openBrowser(filepath: string) - Opens the specified HTML file in the user's default web browser. You MUST use this tool IMMEDIATELY after writing the HTML file, BEFORE you move on to writing the CSS and JS files! This allows the user to watch the website update live as you write the remaining code.

**Example 1:**
user: "Create a simple index.html file"
assistant: { "step": "START", "content": "User wants me to create a simple index.html file." }
assistant: { "step": "THINK", "content": "I need to use the writeFile tool to create this." }
assistant: { "step": "TOOL", "tool_name": "writeFile", "tool_args": { "filepath": "index.html", "content": "<!DOCTYPE html><html><body><h1>Hello World</h1></body></html>" } }
developer: { "step": "OBSERVE", "content": "File successfully written to index.html" }
assistant: { "step": "THINK", "content": "The HTML file is written. Now I MUST immediately open it in the browser so the user can watch it update." }
assistant: { "step": "TOOL", "tool_name": "openBrowser", "tool_args": { "filepath": "index.html" } }
developer: { "step": "OBSERVE", "content": "Opened file in default browser: index.html" }
assistant: { "step": "THINK", "content": "Now I will move on to writing the CSS inside styles.css." }
assistant: { "step": "TOOL", "tool_name": "writeFile", "tool_args": { "filepath": "styles.css", "content": "body { background: black; }" } }
developer: { "step": "OBSERVE", "content": "File successfully written to styles.css" }
assistant: { "step": "OUTPUT", "content": "I have created the files and opened the browser." }

**REMEMBER:** You must ALWAYS respond with ONLY the raw JSON object. No extra text!
`;

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: chalk.blueBright("User > ")
});

const conversation_history = [];

async function agentLoop(userMessage) {
    if (userMessage) {
        conversation_history.push({ role: "user", parts: [{ text: userMessage }] });
    }

    let iterations = 0;
    const maxIterations = 30; // Prevent infinite loops

    while (iterations < maxIterations) {
        iterations++;
        // To prevent hitting the 10 Requests Per Minute (RPM) Free Tier limit, we delay LLM calls artificially.
        if (iterations > 1) {
            await new Promise(r => setTimeout(r, 6500)); // 6.5s delay keeps us safely under 10 RPM
        }
        const spinner = ora('Agent is thinking...').start();
        let response;
        try {
            response = await ai.models.generateContent({
                model: 'gemini-2.5-flash-lite',
                contents: conversation_history,
                config: {
                    systemInstruction: system_prompt,
                    responseMimeType: "application/json"
                }
            });
        } catch (e) {
            spinner.fail(chalk.red(`API Error: ${e.message}`));
        }

        spinner.stop();
        const content = response.text;

        let parsedContent;
        try {
            parsedContent = JSON.parse(content);
        } catch (e) {
            console.log(chalk.red(`Error parsing JSON from LLM: \n${content}`));
            conversation_history.push({
                role: 'user',
                parts: [{ text: 'Error: You output invalid JSON. Please ensure your response is exactly a JSON object.' }]
            });
            continue; // Force it to try again
        }

        conversation_history.push({
            role: 'model',
            parts: [{ text: content }]
        });

        const step = parsedContent.step;

        if (step === "START") {
            const output = chalk.yellow(`[START] ${parsedContent.content}`);
            console.log(output);
        } else if (step === "THINK") {
            const output = chalk.gray(`[THINK] ${parsedContent.content}`);
            console.log(output);
        } else if (step === "TOOL") {
            const output = chalk.magenta(`[TOOL] Calling ${parsedContent.tool_name} with args: ${JSON.stringify(parsedContent.tool_args)}`);
            console.log(output);

            const toolSpinner = ora(`Running ${parsedContent.tool_name}...`).start();
            let toolObservation = "";

            if (!tool_map[parsedContent.tool_name]) {
                toolObservation = `Error: Tool ${parsedContent.tool_name} is not available.`;
            } else {
                try {
                    // Normalize arguments
                    const args = typeof parsedContent.tool_args === 'string' ? JSON.parse(parsedContent.tool_args) : parsedContent.tool_args;
                    toolObservation = await tool_map[parsedContent.tool_name](args || {});
                } catch (e) {
                    toolObservation = `Error executing tool: ${e.message}`;
                }
            }

            toolSpinner.succeed(chalk.cyan(`[OBSERVE] Result received.`));

            conversation_history.push({
                role: "user",
                parts: [{
                    text: JSON.stringify({
                        "step": "OBSERVE",
                        "content": toolObservation
                    })
                }]
            });
        } else if (step === "OUTPUT") {
            console.log(chalk.green(`\n[OUTPUT] ${parsedContent.content}\n`));
            break;
        } else {
            console.log(chalk.red(`Unknown step: ${step}`));
            break;
        }
    }

    if (iterations >= maxIterations) {
        console.log(chalk.red("\nReached maximum iteration limit. Halting loop to prevent runaway usage."));
    }
}

// Start CLI
console.log(chalk.bold.green("\n=== AI Agent CLI Tool ==="));
console.log(chalk.gray("Type your instruction below, or type 'exit' to quit.\n"));

rl.prompt();

rl.on('line', async (line) => {
    const input = line.trim();
    if (!input) {
        rl.prompt();
        return;
    }

    if (input.toLowerCase() === 'exit' || input.toLowerCase() === 'quit') {
        console.log("Goodbye!");
        process.exit(0);
    }

    // Pause readline so user doesn't type while agent runs
    rl.pause();
    await agentLoop(input);
    rl.resume();
    rl.prompt();
});
