# CommentGuardPro

AI-powered spam comment filter for YouTube Chrome Extension.

## Features

- 🤖 AI-powered spam detection using OpenAI
- 🔍 Keyword-based pre-filtering to reduce AI costs
- 👤 Username-based spam detection
- 💾 Firebase caching for analyzed comments
- 📊 Real-time spam filtering on YouTube videos

## Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure API keys:**
   - Copy `config.example.js` to `config.js`
   - Fill in your API keys in `config.js`:
     - Firebase configuration (from Firebase Console)
     - CoinMarketCap API key (optional, for legitimate coin list)

3. **Build the extension:**
   ```bash
   npm run build
   ```

4. **Load the extension in Chrome:**
   - Open Chrome and go to `chrome://extensions/`
   - Enable "Developer mode"
   - Click "Load unpacked"
   - Select the `src` directory

5. **Set your OpenAI API key:**
   - Click the extension icon
   - Enter your OpenAI API key in the popup
   - The extension will use this key for AI analysis

## Development

- **Build once:**
  ```bash
  npm run build
  ```

- **Watch mode (auto-rebuild on file changes):**
  ```bash
  npm start
  ```

## Configuration

The extension uses a `config.js` file for API keys. This file is gitignored and will not be committed to the repository.

- `config.example.js` - Template file (safe to commit)
- `config.js` - Your actual config with API keys (gitignored)

## Services Used

- **OpenAI** - AI spam analysis (user provides API key via popup)
- **Firebase** - Caching analyzed comments and spam data
- **CoinMarketCap** - Fetching legitimate cryptocurrency list

## Cost Optimization

See [docs/COST_OPTIMIZATION.md](docs/COST_OPTIMIZATION.md) for strategies to reduce AI costs, including:
- Enhanced preprocessing heuristics
- Local model support (Ollama, WebGPU)
- Cheaper AI models (GPT-4o mini)
- Shared resource pooling

## TODO

- Handle multiple AI/models
- Pool AI resources among users
  - Ability to set contribution limit
- Add local model support (Ollama, WebGPU)
- Enhanced preprocessing heuristics
- GPT-4o mini support for cost reduction

## License

MIT

