(function (h, o, u, n, d) {
  h = h[d] = h[d] || {
    q: [],
    onReady: function (callback) {
      h.q.push(callback);
    }
  };

  d = o.createElement(u);
  d.async = 1;
  d.src = n;
  d.crossOrigin = "anonymous";

  n = o.getElementsByTagName(u)[0];
  n.parentNode.insertBefore(d, n);
})(
  window,
  document,
  "script",
  "<DATADOG_RUM_CDN_URL>",
  "DD_RUM"
);

window.DD_RUM.onReady(function () {
  window.DD_RUM.init({
    applicationId:
      "<DATADOG_RUM_APPLICATION_ID>",

    clientToken:
      "<DATADOG_RUM_CLIENT_TOKEN>",

    remoteConfiguration: {
      id: "<DATADOG_REMOTE_CONFIGURATION_ID>"
    },

    site:
      "<DATADOG_SITE>",

    service:
      "frontend",

    env:
      "dev",

    version:
      "1.2.1",

    sessionSampleRate:
      100,

    sessionReplaySampleRate:
      20,

    trackResources:
      true,

    trackUserInteractions:
      true,

    trackLongTasks:
      true,

    allowedTracingUrls: [
      "http://localhost:3000"
    ],

    traceSampleRate:
      100,

    defaultPrivacyLevel:
      "mask-user-input"
  });
});