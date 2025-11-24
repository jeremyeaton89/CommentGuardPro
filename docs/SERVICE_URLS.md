# Service URLs and Usage Tracking

Quick reference for service dashboards and usage tracking.

## OpenAI

**Dashboard & API Keys:**
- API Keys: https://platform.openai.com/api-keys
- Usage Dashboard: https://platform.openai.com/usage
- Platform Home: https://platform.openai.com

**Notes:**
- API key starts with `sk-`
- Used for AI-powered spam detection
- Cost is per token usage (prompt + completion tokens)

## CoinMarketCap

**Dashboard & Account:**
- Account Dashboard: https://pro.coinmarketcap.com/account
- API Documentation: https://coinmarketcap.com/api/documentation/v1/

**Notes:**
- API key is hardcoded in `src/scripts/background.js`
- Used to fetch all available legitimate cryptocurrencies (up to 25000)
- Data is cached in Firebase for 24 hours
- API calls made from background script to avoid CORS issues
- Makes paginated requests (5000 per request) until API returns empty response

## Firebase

**Firestore Database:**
- Firestore Console: https://console.firebase.google.com/u/0/project/commentguardpro-a6ab8/firestore/databases/-default-/data/~2Fvideo_analyses
- Project Dashboard: https://console.firebase.google.com/u/0/project/commentguardpro-a6ab8
- Firestore Collections:
  - `video_analyses` - Cached spam analysis results per video
  - `keywords` - Spam keywords/phrases extracted from comments
  - `legitimate_coins` - Cached list of all available cryptocurrencies from CoinMarketCap (up to 25000, paginated requests)

**Project Details:**
- Project ID: `commentguardpro-a6ab8`
- Database: Firestore (default)
- API Key: `AIzaSyBsiaKaxE3gtJerxCSlN3G1aK21O7udOyY`

**Notes:**
- Free tier Firebase
- Used for caching analysis results to reduce AI API costs
- Stores keywords extracted from spam comments
- Caches legitimate coin list from CoinMarketCap

