(function () {
  var OEMBED = "https://www.youtube.com/oembed?url=";
  var THUMB = "https://i.ytimg.com/vi/";

  function videoIdFromThumb(url) {
    var match = String(url || "").match(/\/vi(?:_webp)?\/([^/]+)\//);
    return match ? match[1] : "";
  }

  function videoIdFromSrc(src) {
    return videoIdFromThumb(src);
  }

  function thumbUrl(videoId, name) {
    return THUMB + videoId + "/" + name;
  }

  function currentName(src) {
    var match = String(src || "").match(/\/([^/]+\.jpg)(?:\?|$)/);
    return match ? match[1] : "";
  }

  function setCover(img, videoId, preferredName) {
    if (!videoId) return;
    var next = thumbUrl(videoId, preferredName || "maxresdefault.jpg");
    if (img.getAttribute("src") === next) {
      fillBars(img);
      return;
    }
    img.dataset.videoId = videoId;
    img.dataset.stage = preferredName === "sddefault.jpg" ? "sd" : preferredName === "mqdefault.jpg" ? "mq" : preferredName === "hqdefault.jpg" ? "hq" : "max";
    img.src = next;
  }

  function fallback(img) {
    var videoId = img.dataset.videoId || videoIdFromSrc(img.src);
    var stage = img.dataset.stage || "max";
    if (!videoId) return;
    if (stage === "max") {
      img.dataset.stage = "sd";
      img.src = thumbUrl(videoId, "sddefault.jpg");
      return;
    }
    if (stage === "sd") {
      img.dataset.stage = "mq";
      img.src = thumbUrl(videoId, "mqdefault.jpg");
      return;
    }
    if (stage === "mq") {
      img.dataset.stage = "hq";
      img.src = thumbUrl(videoId, "hqdefault.jpg");
      return;
    }
    img.dataset.stage = "done";
  }

  function isDark(data, width, x, y, threshold) {
    var i = (y * width + x) * 4;
    return data[i] <= threshold && data[i + 1] <= threshold && data[i + 2] <= threshold;
  }

  function edgeBar(data, width, height, side, threshold) {
    var limit = side === "left" || side === "right" ? Math.floor(width * 0.38) : Math.floor(height * 0.28);
    var count = 0;
    var i;
    for (i = 0; i < limit; i += 1) {
      var dark = 0;
      var total = 0;
      var x;
      var y;
      if (side === "left" || side === "right") {
        x = side === "left" ? i : width - 1 - i;
        for (y = 0; y < height; y += 1) {
          total += 1;
          if (isDark(data, width, x, y, threshold)) dark += 1;
        }
      } else {
        y = side === "top" ? i : height - 1 - i;
        for (x = 0; x < width; x += 1) {
          total += 1;
          if (isDark(data, width, x, y, threshold)) dark += 1;
        }
      }
      if (dark / total < 0.9) break;
      count += 1;
    }
    return count;
  }

  function fillBars(img) {
    if (!img.naturalWidth || !img.naturalHeight) return;
    try {
      var canvas = document.createElement("canvas");
      var width = 160;
      var height = Math.max(1, Math.round(width * 9 / 16));
      canvas.width = width;
      canvas.height = height;
      var ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      var srcW = img.naturalWidth;
      var srcH = img.naturalHeight;
      var target = 16 / 9;
      var sx = 0;
      var sy = 0;
      var sw = srcW;
      var sh = srcH;
      if (srcW / srcH < target) {
        sh = srcW / target;
        sy = (srcH - sh) / 2;
      } else if (srcW / srcH > target) {
        sw = srcH * target;
        sx = (srcW - sw) / 2;
      }
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, width, height);
      var pixels = ctx.getImageData(0, 0, width, height).data;
      var left = edgeBar(pixels, width, height, "left", 22);
      var right = edgeBar(pixels, width, height, "right", 22);
      var top = edgeBar(pixels, width, height, "top", 22);
      var bottom = edgeBar(pixels, width, height, "bottom", 22);
      var minSide = Math.max(3, Math.round(width * 0.035));
      var minVert = Math.max(2, Math.round(height * 0.035));
      if (left < minSide) left = 0;
      if (right < minSide) right = 0;
      if (top < minVert) top = 0;
      if (bottom < minVert) bottom = 0;
      var contentW = width - left - right;
      var contentH = height - top - bottom;
      var scale = 1;
      if (contentW > 0 && contentH > 0 && (left || right || top || bottom)) {
        scale = Math.max(width / contentW, height / contentH);
        scale = Math.min(2.4, Math.max(1, scale * 1.01));
      }
      img.style.setProperty("--cover-scale", scale.toFixed(3));
      img.dataset.barScale = String(scale);
    } catch (err) {
      img.style.setProperty("--cover-scale", "1");
    }
  }

  function preferSixteenNine(img, thumbnailUrl) {
    var videoId = videoIdFromThumb(thumbnailUrl) || img.dataset.videoId || videoIdFromSrc(img.src);
    if (!videoId) return;
    var name = currentName(img.src);
    var sameVideo = videoIdFromSrc(img.src) === videoId;
    if (sameVideo && (name === "maxresdefault.jpg" || name === "sddefault.jpg" || name === "mqdefault.jpg")) {
      fillBars(img);
      return;
    }
    setCover(img, videoId, "maxresdefault.jpg");
  }

  function playlistIdFromCard(card) {
    var fromData = card.getAttribute("data-playlist-id");
    if (fromData) return fromData;
    var match = String(card.getAttribute("href") || "").match(/[?&]list=([^&]+)/);
    return match ? decodeURIComponent(match[1]) : "";
  }

  function videoIdFromCard(card) {
    var fromData = card.getAttribute("data-video-id");
    if (fromData) return fromData;
    var img = card.querySelector("img.cover-art");
    if (img && img.dataset.videoId) return img.dataset.videoId;
    var match = String(card.getAttribute("href") || "").match(/[?&]v=([^&]+)/);
    return match ? decodeURIComponent(match[1]) : "";
  }

  function watchUrl(videoId) {
    return "https://www.youtube.com/watch?v=" + encodeURIComponent(videoId);
  }

  function cleanPlaylistUrl(playlistId) {
    return "https://www.youtube.com/playlist?list=" + encodeURIComponent(playlistId);
  }

  function playPlaylistUrl(playlistId, index) {
    var url = cleanPlaylistUrl(playlistId) + "&playnext=1";
    if (index) url += "&index=" + index;
    return url;
  }

  function videoCountFromCard(card) {
    var count = parseInt(card.getAttribute("data-video-count"), 10);
    return count > 0 ? count : 0;
  }

  function randomIndex(count) {
    return Math.floor(Math.random() * count) + 1;
  }

  function assignRandomPlayHref(card) {
    var playlistId = playlistIdFromCard(card);
    var count = videoCountFromCard(card);
    if (!playlistId || !count) return;
    card.href = playPlaylistUrl(playlistId, randomIndex(count));
  }

  function applyCoverToCards(cards, thumbnailUrl) {
    Array.prototype.forEach.call(cards, function (card) {
      var img = card.querySelector("img.cover-art");
      if (img) preferSixteenNine(img, thumbnailUrl);
    });
  }

  function refreshOembedCover(url, cards) {
    fetch(OEMBED + encodeURIComponent(url) + "&format=json")
      .then(function (response) {
        if (!response.ok) throw new Error("oembed");
        return response.json();
      })
      .then(function (payload) {
        if (!payload || !payload.thumbnail_url) return;
        applyCoverToCards(cards, payload.thumbnail_url);
      })
      .catch(function () {
        /* Keep the pre-filled cover if the network or oEmbed request fails. */
      });
  }

  function refreshPlaylistCovers(cards) {
    var cardsById = {};
    var playlistIds = [];
    Array.prototype.forEach.call(cards, function (card) {
      var playlistId = playlistIdFromCard(card);
      if (!playlistId) return;
      if (!cardsById[playlistId]) {
        cardsById[playlistId] = [];
        playlistIds.push(playlistId);
      }
      cardsById[playlistId].push(card);
    });
    playlistIds.forEach(function (playlistId) {
      refreshOembedCover(cleanPlaylistUrl(playlistId), cardsById[playlistId]);
    });
  }

  function refreshVideoCovers(cards) {
    Array.prototype.forEach.call(cards, function (card) {
      if (playlistIdFromCard(card)) return;
      var videoId = videoIdFromCard(card);
      if (!videoId) return;
      refreshOembedCover(watchUrl(videoId), [card]);
    });
  }

  function bindImage(img) {
    img.addEventListener("error", function () {
      fallback(img);
    });
    img.addEventListener("load", function () {
      fillBars(img);
    });
    if (img.complete && img.naturalWidth) fillBars(img);
  }

  function bindRandomPlay(card) {
    function refreshHref() {
      assignRandomPlayHref(card);
    }
    function refreshHrefForNavigation() {
      refreshHref();
      window.setTimeout(refreshHref, 0);
    }
    card.addEventListener("pointerdown", refreshHref);
    card.addEventListener("mousedown", refreshHref);
    card.addEventListener("click", refreshHrefForNavigation);
    card.addEventListener("auxclick", refreshHrefForNavigation);
    card.addEventListener("keydown", function (event) {
      if (event.key === "Enter" || event.key === " ") refreshHrefForNavigation();
    });
  }

  var cards = document.querySelectorAll("a.playlist");
  Array.prototype.forEach.call(cards, function (card) {
    var img = card.querySelector("img.cover-art");
    if (img) bindImage(img);
    if (playlistIdFromCard(card)) bindRandomPlay(card);
  });
  refreshPlaylistCovers(cards);
  refreshVideoCovers(cards);
})();
