/* BizdenBize — helpers of "Görüşler": blog.html, blog-post.html and blog-admin.html. Load it after bb-ortak.js.

   Opening a page sends nothing to other companies, as legal.html says: a picture has to lie with us, a player is loaded
   when the reader opens it.

   bbOwnPicture(address)  the address of a picture in our own storage or on our own site; '' for every other one
   bbYoutube(text)        id of a YouTube video, from its address or the id itself; '' when it is none
   bbPodcast(address)     { url, height, name } of the player of a known podcast service; null for every other address
   bbLoginLink()          address of the login page that leads back to this page
   bbBlogMenu()           puts the picture of the member into the menu; a visitor gets "Giriş Yap" */
(function () {
  'use strict';

  window.bbOwnPicture = function (address) {
    const url = bbUrl(address);
    return /^https:\/\/((www\.)?bizdenbize\.com|nsizpnhffjmockgeyqto\.supabase\.co)\//.test(url) ? url : '';
  };

  window.bbYoutube = function (text) {
    const s = String(text || '').trim();
    if (/^[\w-]{11}$/.test(s)) return s;
    const found = /^(?:https?:\/\/)?(?:(?:[\w-]+\.)?youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})(?![\w-])/i.exec(s);
    return found ? found[1] : '';
  };

  // Only these services may show their player in our page
  const PODCASTS = [
    { host: /^open\.spotify\.com$/, height: 232, name: 'Spotify' },
    { host: /^embed\.podcasts\.apple\.com$/, height: 175, name: 'Apple Podcasts' },
    { host: /^(www\.)?buzzsprout\.com$/, height: 200, name: 'Buzzsprout' },
    { host: /^share\.transistor\.fm$/, height: 180, name: 'Transistor' },
    { host: /^player\.captivate\.fm$/, height: 170, name: 'Captivate' },
    { host: /^(www\.)?podbean\.com$/, height: 150, name: 'Podbean' },
    { host: /^player\.redcircle\.com$/, height: 180, name: 'RedCircle' },
    { host: /^w\.soundcloud\.com$/, height: 166, name: 'SoundCloud' },
    { host: /^(www\.)?youtube-nocookie\.com$/, height: 200, name: 'YouTube' },
  ];
  window.bbPodcast = function (address) {
    if (!bbUrl(address)) return null;
    const url = new URL(bbUrl(address));
    // The address people share is not the one of the player: open.spotify.com/episode/… → open.spotify.com/embed/episode/…
    if (url.hostname === 'open.spotify.com' && !url.pathname.startsWith('/embed/')) url.pathname = '/embed' + url.pathname;
    if (/^(www\.)?podcasts\.apple\.com$/.test(url.hostname)) url.hostname = 'embed.podcasts.apple.com';
    const service = PODCASTS.find((p) => p.host.test(url.hostname));
    return service ? { url: url.href, height: service.height, name: service.name } : null;
  };

  window.bbLoginLink = () => '/login.html?redirect=' + encodeURIComponent(location.pathname.slice(1) + location.search);
  window.bbBlogMenu = async function () {
    if (await bbToken()) return bbMenuPicture();
    const link = document.createElement('a');
    link.className = 'nav-login';
    link.href = bbLoginLink();
    link.textContent = 'Giriş Yap';
    document.getElementById('nav-avatar').replaceWith(link);
  };
})();
