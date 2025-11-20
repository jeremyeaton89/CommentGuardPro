# Store Schema Documentation

This document defines the data schema for the Firebase Firestore store used to cache YouTube comment analysis results.

## Firestore Collection

**Collection Name:** `video_analyses`

**Document ID:** YouTube video ID (e.g., `"dQw4w9WgXcQ"`)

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
      "stringValue": "{\"comments\":[{\"username\":\"JohnDoe\",\"comment\":\"Great video!\",\"rating\":42,\"replyCount\":3,\"analysis\":{\"spam\":\"NO\",\"confidence\":\"2\"}},{\"username\":\"SpamBot123\",\"comment\":\"Check out this crypto coin!\",\"rating\":0,\"replyCount\":0,\"analysis\":{\"spam\":\"YES\",\"confidence\":\"8\"}}],\"timestamp\":1705320000000}"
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
      "comment": "Check out this crypto coin!",
      "rating": 0,
      "replyCount": 0,
      "analysis": {
        "spam": "YES",
        "confidence": "8"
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
| `analysis.spam` | string | "YES" or "NO" | Yes |
| `analysis.confidence` | string | Confidence level "1" through "10" | Yes |

## Usage Notes

1. **Merging Strategy**: When saving new analysis, existing comments are preserved and new comments are appended (duplicates are skipped)

2. **Storage Format**: `analysis_data` is stored as a JSON string because Firestore REST API requires explicit field types

3. **Cache Invalidation**: Cache age is calculated from `updated_at` field, not the `timestamp` inside `analysis_data`

4. **Document ID**: The document ID is the YouTube video ID, making lookups very fast

5. **Comments Count**: The `comments_count` field represents the total number of unique comments saved for the video after merging. It is automatically calculated and updated whenever comments are saved, ensuring it always reflects the current total count of comments in the `analysis_data.comments` array.

## Related Files

- `src/lib/store.js` - Implementation of store functions
- `src/scripts/ai_start.js` - Usage of store functions
- `FIREBASE_SETUP.md` - Firebase setup instructions


