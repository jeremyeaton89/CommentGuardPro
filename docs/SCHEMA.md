# Store Schema Documentation

This document defines the data schema for the Firebase Firestore store used to cache YouTube comment analysis results.

## Firestore Collections

### Collection 1: `video_analyses`

**Collection Name:** `video_analyses`

**Document ID:** YouTube video ID (e.g., `"dQw4w9WgXcQ"`)

### Collection 2: `keywords`

**Collection Name:** `keywords`

**Document ID:** Normalized phrase (e.g., `"100x"`, `"moonshoot"`, `"check_out_crypto"`)

### Collection 3: `spam_usernames`

**Collection Name:** `spam_usernames`

**Document ID:** Normalized username (lowercase, e.g., `"spambot123"`, `"cryptopromoter"`)

**Document Structure:**
```typescript
{
  fields: {
    username: {
      stringValue: string  // The spam username (normalized, lowercase)
    },
    count: {
      integerValue: string  // Number of spam comments seen from this username
    },
    updated_at: {
      timestampValue: string  // ISO 8601 timestamp of last update
    }
  }
}
```

**Example:**
```json
{
  "fields": {
    "username": {
      "stringValue": "spambot123"
    },
    "count": {
      "integerValue": "5"
    },
    "updated_at": {
      "timestampValue": "2024-01-15T10:30:00.000Z"
    }
  }
}
```

**Notes:**
- Each username is stored as a separate document in the collection
- Document ID is the normalized (lowercase) username
- `count` tracks how many spam comments we've seen from this username
- Useful for identifying repeat spammers

## Document Structure

### Firestore Document Format

```typescript
{
  fields: {
    video_id: {
      stringValue: string  // YouTube video ID
    },
    analysis_data: {
      stringValue: string  // JSON stringified AnalysisData
    },
    comments_count: {
      integerValue: string  // Total number of comments saved for this video
    },
    updated_at: {
      timestampValue: string  // ISO 8601 timestamp
    }
  }
}
```

### Parsed Data Structure (AnalysisData)

```typescript
interface AnalysisData {
  comments: CommentWithAnalysis[];
  timestamp: number;  // Unix timestamp in milliseconds
}

interface CommentWithAnalysis {
  username: string;   // YouTube username/author name
  comment: string;    // Full comment text
  rating: number;     // Number of likes/upvotes (0 if none)
  replyCount: number; // Number of replies (0 if none)
  keywords?: string[]; // Array of spam keywords/phrases extracted from comment (only for spam comments)
  method: string;     // "ai" | "keyword" | "username" - How the comment was classified
  analysis: {
    spam: string;     // "YES" | "NO"
    confidence: string; // "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "10"
  };
}
```

## Example Document

### Firestore Document (raw)
```json
{
  "fields": {
    "video_id": {
      "stringValue": "dQw4w9WgXcQ"
    },
    "analysis_data": {
      "stringValue": "{\"comments\":[{\"username\":\"JohnDoe\",\"comment\":\"Great video!\",\"rating\":42,\"replyCount\":3,\"analysis\":{\"spam\":\"NO\",\"confidence\":\"2\"}},{\"username\":\"SpamBot123\",\"comment\":\"Check out GROK1234! It will go 100x!\",\"rating\":0,\"replyCount\":0,\"keywords\":[\"grok1234\",\"100x\",\"check out\"],\"analysis\":{\"spam\":\"YES\",\"confidence\":\"8\"}}],\"timestamp\":1705320000000}"
    },
    "comments_count": {
      "integerValue": "2"
    },
    "updated_at": {
      "timestampValue": "2024-01-15T10:30:00.000Z"
    }
  }
}
```

### Parsed AnalysisData
```json
{
  "comments": [
    {
      "username": "JohnDoe",
      "comment": "Great video!",
      "rating": 42,
      "replyCount": 3,
      "analysis": {
        "spam": "NO",
        "confidence": "2"
      }
    },
      {
        "username": "SpamBot123",
        "comment": "Check out GROK1234! It will go 100x!",
        "rating": 0,
        "replyCount": 0,
        "keywords": ["grok1234", "100x", "check out"],
        "method": "keyword",
        "analysis": {
          "spam": "YES",
          "confidence": "9"
        }
      }
  ],
  "timestamp": 1705320000000
}
```

## Data Constraints

### Unique Key
- Comments are uniquely identified by: `${username}:${comment.trim()}`
- Duplicate comments (same username + same text) are automatically merged

### Cache Expiration
- Cache is considered valid for **7 days** from `updated_at` timestamp
- Expired caches are ignored and new analysis is performed

### Field Descriptions

| Field | Type | Description | Required |
|-------|------|-------------|----------|
| `video_id` | string | YouTube video ID (document ID) | Yes |
| `analysis_data` | string | JSON stringified `AnalysisData` object | Yes |
| `comments_count` | integer | Total number of comments saved for this video | Yes |
| `updated_at` | timestamp | ISO 8601 timestamp of last update | Yes |
| `comments` | array | Array of `CommentWithAnalysis` objects (inside `analysis_data`) | Yes |
| `timestamp` | number | Unix timestamp (ms) when data was created (inside `analysis_data`) | Yes |
| `username` | string | YouTube username/author name | Yes |
| `comment` | string | Full comment text | Yes |
| `rating` | number | Number of likes/upvotes (0 if none) | Yes |
| `replyCount` | number | Number of replies (0 if none) | Yes |
| `keywords` | array | Array of spam keywords/phrases (only present for spam comments) | No |
| `analysis.spam` | string | "YES" or "NO" | Yes |
| `analysis.confidence` | string | Confidence level "1" through "10" | Yes |

## Usage Notes

1. **Merging Strategy**: When saving new analysis, existing comments are preserved and new comments are appended (duplicates are skipped)

2. **Storage Format**: `analysis_data` is stored as a JSON string because Firestore REST API requires explicit field types

3. **Cache Invalidation**: Cache age is calculated from `updated_at` field, not the `timestamp` inside `analysis_data`

4. **Document ID**: The document ID is the YouTube video ID, making lookups very fast

5. **Comments Count**: The `comments_count` field represents the total number of unique comments saved for the video after merging. It is automatically calculated and updated whenever comments are saved, ensuring it always reflects the current total count of comments in the `analysis_data.comments` array.

## Keywords Collection

**Collection Name:** `keywords`

**Purpose:** Stores phrases/keywords extracted from spam comments to build a database of spam indicators.

**Document ID:** Numeric ID starting from 0, incremented for each new keyword (e.g., `"0"`, `"1"`, `"2"`)

### Document Structure

```typescript
{
  fields: {
    phrase: {
      stringValue: string  // Normalized phrase (lowercase, trimmed)
    },
    updated_at: {
      timestampValue: string  // ISO 8601 timestamp of last update
    }
  }
}
```

### Field Descriptions

| Field | Type | Description | Required |
|-------|------|-------------|----------|
| `phrase` | string | Normalized phrase extracted from spam comments | Yes |
| `updated_at` | timestamp | ISO 8601 timestamp of last update | Yes |

### Example Document

```json
{
  "fields": {
    "phrase": {
      "stringValue": "grok1234"
    },
    "updated_at": {
      "timestampValue": "2024-01-15T10:30:00.000Z"
    }
  }
}
```

### Usage Notes

1. **Document ID**: Documents use numeric IDs starting from 0, incrementing for each new keyword
   - First keyword: ID `"0"`
   - Second keyword: ID `"1"`
   - And so on...

2. **Normalization**: All phrases are normalized to lowercase, trimmed, and extra whitespace removed before saving

3. **Duplicate Prevention**: Before saving, the system checks if the keyword already exists to prevent duplicates

4. **ID Assignment**: The next available ID is determined by finding the highest existing ID and incrementing it

5. **Extraction**: Keywords are automatically extracted from spam comments with confidence >= 5

6. **Pattern Matching**: The system extracts:
   - URLs (e.g., "http://example.com")
   - Email addresses
   - Phone numbers
   - WhatsApp links
   - "Click here" phrases
   - Obscure coin names with numbers (e.g., "GROK1234")

7. **Automatic Updates**: Keywords are saved automatically when spam comments are analyzed

8. **Cross-Video Detection**: Keywords are checked globally across all videos to catch repeat spammers before AI analysis

### Collection 3: `spam_usernames`

**Collection Name:** `spam_usernames`

**Purpose:** Stores usernames that have been identified as spam accounts, enabling fast cross-video spam detection.

**Document ID:** Normalized username (lowercase, sanitized for Firestore, e.g., `"spambot123"`, `"cryptopromoter"`)

**Document Structure:**
```typescript
{
  fields: {
    username: {
      stringValue: string  // The spam username (normalized, lowercase)
    },
    updated_at: {
      timestampValue: string  // ISO 8601 timestamp of when it was first added
    }
  }
}
```

**Example:**
```json
{
  "fields": {
    "username": {
      "stringValue": "spambot123"
    },
    "updated_at": {
      "timestampValue": "2024-01-15T10:30:00.000Z"
    }
  }
}
```

**Field Descriptions:**

| Field | Type | Description | Required |
|-------|------|-------------|----------|
| `username` | string | The spam username (normalized to lowercase) | Yes |
| `updated_at` | timestamp | ISO 8601 timestamp of when the username was first added | Yes |

**Usage Notes:**

1. **Document ID**: The document ID is the normalized (lowercase) username, sanitized for Firestore compatibility (special characters replaced with underscores)

2. **Idempotent Operation**: When a username already exists, it's not updated - the operation is idempotent

3. **Automatic Population**: Usernames are automatically added to this collection when:
   - AI identifies a spam comment with confidence >= 5
   - Keyword matching identifies a spam comment
   - A cached spam comment is processed

4. **Cross-Video Detection**: This collection is checked BEFORE AI analysis for all videos, enabling fast detection of repeat spammers

5. **Pre-AI Filtering**: Comments from known spam usernames are immediately marked as spam (confidence 8/10) without AI analysis, saving costs

6. **Normalization**: Usernames are normalized to lowercase and trimmed before saving

## Related Files

- `src/lib/store.js` - Implementation of store functions
- `src/lib/username-checker.js` - Username-based spam detection
- `src/scripts/start.js` - Usage of store functions
- `docs/FIREBASE_SETUP.md` - Firebase setup instructions


