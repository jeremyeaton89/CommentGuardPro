# Cost & Performance Analysis: Firebase

## At Scale: Cost Analysis

### Assumptions for Scale
- **100,000 videos** analyzed (each ~20KB JSON = ~2GB total)
- **1 million reads/month** (popular videos get many cache hits)
- **10,000 writes/month** (new videos analyzed)

### Firebase Pricing
- **Storage**: 1GB free, then **$0.18/GB/month**
- **Reads**: 50K/day free (1.5M/month), then **$0.06 per 100K reads**
- **Writes**: 20K/day free (600K/month), then **$0.18 per 100K writes**

**Cost at scale:**
- Storage: 2GB - 1GB free = 1GB × $0.18 = **$0.18/month**
- Reads: 1M reads - 1.5M free = **$0/month** (within free tier!)
- Writes: 10K writes - 600K free = **$0/month** (within free tier!)
- **Total: ~$0.18/month**

## Performance

Firebase Firestore is **optimized for this use case**:
- ✅ Global CDN
- ✅ Edge caching
- ✅ Sub-100ms response times
- ✅ 99.9%+ uptime
- ✅ Optimized for simple key-value lookups (video_id → analysis)

## Why Firebase is Ideal:

1. **Low Cost**: $0.18/month at 1M reads/month
   - Free tier covers 1.5M reads/month
   - 1GB free storage

2. **Excellent Free Tier for Reads**:
   - 50K reads/day = 1.5M/month **free**
   - Perfect for cache-heavy workloads

3. **Predictable Costs**:
   - Pay per operation (easy to predict)
   - Clear pricing model

4. **High Performance**:
   - Optimized for key-value lookups
   - Global edge network

## Real-World Scenarios

**Popular video analyzed by 1,000 users:**
- Firebase: 1,000 reads = **$0** (within 50K/day free tier)

**1,000 new videos analyzed:**
- Firebase: 1,000 writes = **$0** (within 20K/day free tier)

**At 10x scale (10M reads/month):**
- Firebase: 10M reads - 1.5M free = 8.5M reads = **$5.10/month**

## Conclusion

For a shared cache that will scale to many videos and users:
- ✅ **Cheaper** at scale (especially with many reads)
- ✅ **Better free tier** for read-heavy workloads
- ✅ **Same performance**
- ✅ **Simpler setup** (no SQL)

The only advantage Supabase has (SQL queries) doesn't matter for this use case since we're just doing simple key-value lookups.

