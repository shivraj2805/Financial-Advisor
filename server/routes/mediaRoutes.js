const express = require('express');
const passport = require('passport');
const rateLimit = require('express-rate-limit');
const axios = require('axios');

const router = express.Router();
const authenticateUser = passport.authenticate('jwt', { session: false });

const mediaLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many media requests. Please slow down.' }
});

router.use(authenticateUser);
router.use(mediaLimiter);

/**
 * GET /api/media/news
 * Server-side proxy for financial/business news so API keys never ship to the browser.
 */
router.get('/news', async (req, res) => {
  try {
    const apiKey = process.env.NEWS_API_KEY;
    if (!apiKey) {
      return res.status(503).json({
        success: false,
        error: 'News service is not configured on the server (missing NEWS_API_KEY).'
      });
    }

    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    const type = typeof req.query.type === 'string' ? req.query.type.trim() : 'top';

    let targetUrl = 'https://newsapi.org/v2/top-headlines';
    let params = { country: 'us', apiKey };

    if (q) {
      targetUrl = 'https://newsapi.org/v2/everything';
      params = { q, apiKey };
    } else if (type === 'entrepreneurs') {
      targetUrl = 'https://newsapi.org/v2/everything';
      params = { q: 'small entrepreneurs india', apiKey };
    } else if (type === 'business-hindi') {
      targetUrl = 'https://newsapi.org/v2/everything';
      params = { q: 'business', language: 'hi', apiKey };
    }

    const response = await axios.get(targetUrl, {
      params,
      timeout: 10000
    });

    const rawArticles = Array.isArray(response.data?.articles) ? response.data.articles : [];
    const articles = rawArticles.filter((article) => article?.source?.id);

    return res.json({
      success: true,
      articles
    });
  } catch (err) {
    const upstreamStatus = err.response?.status;
    if (upstreamStatus === 401 || upstreamStatus === 403) {
      return res.status(502).json({
        success: false,
        error: 'News provider rejected the server API key (check NEWS_API_KEY in server/.env).'
      });
    }
    const status = upstreamStatus && upstreamStatus >= 400 && upstreamStatus < 500 && upstreamStatus !== 401
      ? upstreamStatus
      : 502;
    return res.status(status).json({
      success: false,
      error: 'Unable to fetch financial news right now.'
    });
  }
});

/**
 * GET /api/media/shorts
 * Server-side proxy for financial education YouTube Shorts.
 */
router.get('/shorts', async (req, res) => {
  try {
    const apiKey = process.env.YOUTUBE_API_KEY;
    if (!apiKey) {
      return res.status(503).json({
        success: false,
        error: 'Shorts service is not configured on the server (missing YOUTUBE_API_KEY).'
      });
    }

    const q = typeof req.query.q === 'string' && req.query.q.trim()
      ? req.query.q.trim().slice(0, 80)
      : 'Finance tips';
    const pageToken = typeof req.query.pageToken === 'string' ? req.query.pageToken.trim().slice(0, 64) : '';

    const searchResponse = await axios.get('https://www.googleapis.com/youtube/v3/search', {
      params: {
        part: 'snippet',
        maxResults: 10,
        q: `${q} #shorts`,
        type: 'video',
        videoDuration: 'short',
        order: 'date',
        videoDefinition: 'high',
        ...(pageToken ? { pageToken } : {}),
        key: apiKey
      },
      timeout: 10000
    });

    const items = Array.isArray(searchResponse.data?.items) ? searchResponse.data.items : [];
    const videoIds = items.map((item) => item.id?.videoId).filter(Boolean);
    if (videoIds.length === 0) {
      return res.json({
        success: true,
        nextPageToken: searchResponse.data?.nextPageToken || '',
        shorts: []
      });
    }

    const detailsResponse = await axios.get('https://www.googleapis.com/youtube/v3/videos', {
      params: {
        part: 'statistics,contentDetails,snippet',
        id: videoIds.join(','),
        key: apiKey
      },
      timeout: 10000
    });

    const detailItems = Array.isArray(detailsResponse.data?.items) ? detailsResponse.data.items : [];
    const shorts = detailItems
      .filter((video) => {
        const duration = String(video?.contentDetails?.duration || '');
        const match = duration.match(/PT(?:(\d+)M)?(?:(\d+)S)?/);
        if (!match) return false;
        const minutes = parseInt(match[1], 10) || 0;
        const seconds = parseInt(match[2], 10) || 0;
        return minutes * 60 + seconds <= 60;
      })
      .map((video) => ({
        id: video.id,
        title: video.snippet?.title || '',
        channelTitle: video.snippet?.channelTitle || '',
        likes: video.statistics?.likeCount || '0',
        comments: video.statistics?.commentCount || '0',
        description: video.snippet?.description || ''
      }));

    return res.json({
      success: true,
      nextPageToken: searchResponse.data?.nextPageToken || '',
      shorts
    });
  } catch (err) {
    return res.status(502).json({
      success: false,
      error: 'Unable to fetch educational shorts right now.'
    });
  }
});

module.exports = router;
