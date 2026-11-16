const { DateTime } = require("luxon");

function userMarkdownSetup(md) {
  // The md parameter stands for the markdown-it instance used throughout the site generator.
  // Feel free to add any plugin you want here instead of /.eleventy.js
}
function userEleventySetup(eleventyConfig) {
  // The eleventyConfig parameter stands for the the config instantiated in /.eleventy.js.
  // Feel free to add any plugin you want here instead of /.eleventy.js
  // 1. Custom Luxon date filter
    eleventyConfig.addFilter("date", function (dateVal, format = "yyyy-MM-dd HH:mm") {
      if (!dateVal) return "";
      const parsed = dateVal instanceof Date
        ? DateTime.fromJSDate(dateVal)
        : DateTime.fromISO(String(dateVal));

      return parsed.isValid ? parsed.toFormat(format) : String(dateVal);
    });

    // 2. Custom mixed microblog + full post timeline collection
    eleventyConfig.addCollection("timeline", function (collectionApi) {
      return collectionApi
        .getFilteredByTag("note")
        .filter((item) => {
          const tags = item.data.tags || [];
          const dgType = item.data["dg-type"] || item.data.type;
          const isMicro = tags.includes("micro") || dgType === "micro";
          const isPost = tags.includes("post") || dgType === "post";
          return !item.data["dg-home"] && (isMicro || isPost);
        })
        .sort((a, b) => {
          const dateA = new Date(a.data.created || a.date);
          const dateB = new Date(b.data.created || b.date);
          return dateB - dateA;
        });
    });
}
exports.userMarkdownSetup = userMarkdownSetup;
exports.userEleventySetup = userEleventySetup;
