# Feedback Signal Hub

A Cloudflare Workers application that ingests noisy, multi-channel user feedback, stores it in D1, and uses Workers AI to generate structured product insights.

## Live Demo
https://cf-feedback-hub.hamzaraza.workers.dev

## Features
- Seed mock user feedback from multiple channels (Twitter, GitHub, Support, Forum)
- Store and retrieve feedback using Cloudflare D1
- Analyze feedback using Workers AI
- Extract themes, sentiment, and urgent issues
- Simple, clean UI for reviewing feedback and insights

## Tech Stack
- Cloudflare Workers
- Cloudflare D1
- Workers AI
- TypeScript
- Wrangler

## Project Structure
