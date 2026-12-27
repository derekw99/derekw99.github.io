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

  var ART_SHOW_FALLBACK = [
    { id: "LsNAePeH4nY", duration: "3:22", title: "江南风景 Landscapes in Southern China: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "h6wMselKV34", duration: "3:36", title: "中国画 菊(2) Chrysanthemums: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "KtlzoPtor0g", duration: "2:45", title: "菊 Chrysanthemums: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "P-ovGUgqnmI", duration: "4:02", title: "松 Pines: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "jA3vsSRaReY", duration: "7:42", title: "竹 Bamboo: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "D0FurUc3Tw8", duration: "4:42", title: "梅 Plum Blossom: Chinese Paintings by Huangxin Wang (Derek)" },
    { id: "V4m98BR34Jk", duration: "4:02", title: "国兰: Cymbidium (Boat Orchids) - Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "eC6_AB1qHKM", duration: "2:34", title: "洋兰 Orchids: Cattleya Orchids - Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "qcA0yLvzBjE", duration: "5:13", title: "梅兰竹菊“四君子” Plums, Orchids, Bamboos and Chrysanthemums: The Four Gentlemen: by Wang, Huangxin (Derek)" },
    { id: "IP4D-6zLYWs", duration: "7:21", title: "三远：平远，高远，深远 - 3 Perspectives in Chinese Painting by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "24ogj67pw7Q", duration: "0:32", title: "恭贺新禧 Happy Chinese New Year: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "mF61Hs3rMLo", duration: "6:27", title: "动物 - Animals: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "5v4epzfO310", duration: "6:28", title: "蔬果 - Foods: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "AnKoN_x9Ans", duration: "3:56", title: "贺岁2023 - Happy New Year: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "miIC_9mBgig", duration: "0:56", title: "Season's Greetings - Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "8nMQZyALDTU", duration: "6:20", title: "鱼 Fish: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "Lxp1huoZuvw", duration: "1:31", title: "Season's Greetings - Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "pvg2IrzDLr8", duration: "5:54", title: "树 Trees: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "xhZTNzTMTnw", duration: "6:29", title: "花木(秋天) Flowers in Autumn: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "bj2Ethpehvk", duration: "6:27", title: "花木(夏日) Flowers (Summer): Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "E6DC_Lkg2_M", duration: "6:14", title: "花木(晚冬至春) Flowers (Winter/Spring): Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "aQQvYB5Pa60", duration: "7:15", title: "山水3 Landscapes: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "a0wRzjdPJ78", duration: "5:32", title: "山水2 Landscapes: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "cTV6biY2JHU", duration: "5:31", title: "山水 Landscapes: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "7erArYUxskI", duration: "6:16", title: "兰 Orchids: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "FaDkqwo3nH0", duration: "6:22", title: "竹 Bamboo: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "duF2oKRRNQg", duration: "5:16", title: "水墨 The Joy of Ink: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "HZLk6_NK43A", duration: "5:28", title: "花鸟 Flowers and Birds: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "lXXWL6-eVYQ", duration: "6:12", title: "瓶花系列 Flowers with Vase: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "3bFy9mvROqw", duration: "3:27", title: "冬 Winter: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "n9x2VLD1tm0", duration: "2:47", title: "柳 Willow: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "Mu6GoZutHVE", duration: "3:05", title: "白描 BaiMiao - The Art of Lines: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "LaGwROdwVX0", duration: "4:51", title: "荷花 Lotus: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "syAKLHuykw8", duration: "3:34", title: "古意山水 Landscapes in Ancient Style: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "3mzqlMlnc64", duration: "4:34", title: "大树 Trees: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "6DL-SmLWuoc", duration: "3:32", title: "金鱼 Gold Fish: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "-Im4mz1HUq4", duration: "4:32", title: "水仙 Daffodils: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "mh_AhmRf-xg", duration: "2:32", title: "玉兰辛夷 Magnolia: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "k9yXN_NpDoU", duration: "3:14", title: "牡丹 Peonies: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "540b2eL10Xg", duration: "2:26", title: "玫瑰 Roses: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "ErhCPaSI578", duration: "2:34", title: "写生（1）: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "pJa4NCLdlAA", duration: "2:26", title: "写生（2）: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "GBt4nA8kstg", duration: "2:09", title: "2023 山水 Landscapes: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" },
    { id: "hp6k95VljrY", duration: "2:17", title: "2024 山水 Landscapes: Chinese Paintings by 王璜鑫 Wang, Huangxin (Derek)" }
  ];

  var TITLE_SUFFIXES = [
    /[:：]\s*Chinese Paintings by 王璜鑫 Wang, Huangxin \(Derek\)\s*$/i,
    /\s*[-–—]\s*Chinese Paintings by 王璜鑫 Wang, Huangxin \(Derek\)\s*$/i,
    /[:：]\s*Chinese Paintings by Huangxin Wang \(Derek\)\s*$/i,
    /[:：]\s*by Wang, Huangxin \(Derek\)\s*$/i,
    /\s+by 王璜鑫 Wang, Huangxin \(Derek\)\s*$/i
  ];

  var artShowPool = ART_SHOW_FALLBACK.slice();
  var SLIDE_PICK_COUNT = 7;

  function formatDuration(value) {
    var raw = String(value == null ? "" : value).trim();
    if (!raw) return "";
    if (/^\d+$/.test(raw)) {
      var total = parseInt(raw, 10);
      var minutes = Math.floor(total / 60);
      var seconds = total % 60;
      return minutes + ":" + (seconds < 10 ? "0" : "") + seconds;
    }
    var parts = raw.split(":");
    if (parts.length === 2 && /^\d+$/.test(parts[0]) && /^\d+$/.test(parts[1])) {
      var mins = parseInt(parts[0], 10);
      var secs = parseInt(parts[1], 10);
      return mins + ":" + (secs < 10 ? "0" : "") + secs;
    }
    return raw;
  }

  function displayTitle(title) {
    var text = String(title || "").trim();
    var i;
    for (i = 0; i < TITLE_SUFFIXES.length; i += 1) {
      text = text.replace(TITLE_SUFFIXES[i], "").trim();
    }
    return text || String(title || "");
  }

  function fisherYates(list) {
    var copy = list.slice();
    var i;
    for (i = copy.length - 1; i > 0; i -= 1) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function normalizeArtShowVideos(payload) {
    var list = Array.isArray(payload) ? payload : payload && Array.isArray(payload.videos) ? payload.videos : [];
    var videos = [];
    var seen = {};
    list.forEach(function (item) {
      if (!item || !item.id || seen[item.id]) return;
      seen[item.id] = true;
      videos.push({
        id: String(item.id),
        duration: item.duration,
        title: String(item.title || item.id)
      });
    });
    return videos;
  }

  function poolSignature(list) {
    return list.map(function (item) { return item.id; }).join(",");
  }

  function updateArtShowCount(count) {
    var card = document.querySelector("[data-art-show-card]");
    var label = document.querySelector("[data-art-show-count]");
    if (card) {
      card.setAttribute("data-video-count", String(count));
      assignRandomPlayHref(card);
    }
    if (label) label.textContent = count + (count === 1 ? " video" : " videos");
  }

  function slideVideoCard(video) {
    var title = String(video.title || video.id);
    var shortTitle = displayTitle(title);
    var card = document.createElement("a");
    card.className = "playlist slide-video";
    card.href = watchUrl(video.id);
    card.target = "_blank";
    card.rel = "noopener noreferrer";
    card.setAttribute("data-video-id", video.id);
    card.setAttribute("title", title);
    card.setAttribute("aria-label", title);

    var cover = document.createElement("span");
    cover.className = "cover";
    var img = document.createElement("img");
    img.className = "cover-art";
    img.src = thumbUrl(video.id, "hqdefault.jpg");
    img.alt = shortTitle;
    img.width = 480;
    img.height = 360;
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.dataset.videoId = video.id;
    img.dataset.stage = "hq";
    cover.appendChild(img);

    var body = document.createElement("span");
    body.className = "body";
    var titleEl = document.createElement("span");
    titleEl.className = "title";
    titleEl.textContent = shortTitle;
    var meta = document.createElement("span");
    meta.className = "meta";
    var duration = document.createElement("span");
    duration.textContent = formatDuration(video.duration);
    var go = document.createElement("span");
    go.className = "go";
    go.textContent = "Watch video";
    meta.appendChild(duration);
    meta.appendChild(go);
    body.appendChild(titleEl);
    body.appendChild(meta);
    card.appendChild(cover);
    card.appendChild(body);
    return card;
  }

  function bindCard(card) {
    if (!card || card.dataset.bound === "1") return;
    card.dataset.bound = "1";
    var img = card.querySelector("img.cover-art");
    if (img) bindImage(img);
    if (playlistIdFromCard(card)) bindRandomPlay(card);
  }

  function bindCards(cards) {
    Array.prototype.forEach.call(cards, bindCard);
  }

  function renderSlideVideos() {
    var grid = document.getElementById("slide-show-grid");
    if (!grid) return;
    Array.prototype.forEach.call(grid.querySelectorAll("a.slide-video"), function (card) {
      card.parentNode.removeChild(card);
    });
    var picks = fisherYates(artShowPool).slice(0, Math.min(SLIDE_PICK_COUNT, artShowPool.length));
    picks.forEach(function (video) {
      var card = slideVideoCard(video);
      grid.appendChild(card);
      bindCard(card);
    });
    refreshVideoCovers(grid.querySelectorAll("a.slide-video"));
  }

  function applyArtShowPool(videos, reshuffle) {
    if (!videos.length) return;
    var changed = poolSignature(videos) !== poolSignature(artShowPool);
    artShowPool = videos;
    updateArtShowCount(artShowPool.length);
    if (reshuffle || changed || !document.querySelector("#slide-show-grid a.slide-video")) {
      renderSlideVideos();
    }
  }

  function loadArtShowVideos() {
    applyArtShowPool(ART_SHOW_FALLBACK, true);
    if (typeof fetch !== "function") return;
    fetch("art-show-videos.json", { cache: "no-cache" })
      .then(function (response) {
        if (!response.ok) throw new Error("art-show-videos");
        return response.json();
      })
      .then(function (payload) {
        var videos = normalizeArtShowVideos(payload);
        if (videos.length) applyArtShowPool(videos, false);
      })
      .catch(function () {
        /* Keep the inline catalog if the JSON file cannot be loaded, including file://. */
      });
  }

  var shuffleButton = document.getElementById("shuffle-slides");
  if (shuffleButton) {
    shuffleButton.addEventListener("click", function () {
      renderSlideVideos();
    });
  }

  loadArtShowVideos();

  var cards = document.querySelectorAll("a.playlist");
  bindCards(cards);
  refreshPlaylistCovers(cards);
  refreshVideoCovers(cards);
})();
