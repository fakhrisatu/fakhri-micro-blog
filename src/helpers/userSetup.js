const { DateTime } = require("luxon");

function userMarkdownSetup(md) {
  // The md parameter stands for the markdown-it instance used throughout the site generator.
  // Feel free to add any plugin you want here instead of /.eleventy.js

  //Override the default image renderer to wrap images with alt text in <figure> + <figcaption>
  const defaultImageRender =
    md.renderer.rules.image ||
    function (tokens, idx, options, env, self) {
      return self.renderToken(tokens, idx, options);
    };
  md.renderer.rules.image = function (tokens, idx, options, env, self) {
    const token = tokens[idx];
    const altText = token.content || "";

    // Split on "|" or "\|"
    const parts = altText.split(/\\?\|/).map((p) => p.trim()).filter(Boolean);

    //1. Remove leading filename if Digital Garden prepended it
    if (parts.length > 0 && /\.(png|jpe?g|gif|webp|svg|avif)$/i.test(parts[0])) {
      parts.shift();
    }

    //2. remove trailing resize or alignment parameters
    while (
      parts.length > 0 &&
      (/^(\d+(x\d+)?)$/i.test(parts[parts.length - 1]) ||
        /^(left|right|center)$/i.test(parts[parts.length -1]))
    ) {
      parts.pop();
    }
    // // Strip Obsidian resize parameters if present  also ignore default filenames if no real caption was written.
    const cleanCaption = parts.join(" | ").trim();

    if (!cleanCaption) {
      return defaultImageRender(tokens, idx, options, env, self);
    }

    // Update the img alt attribute to the cleaned caption
    token.attrSet("alt", cleanCaption);
    const imgHtml = defaultImageRender(tokens, idx, options, env, self);

    return `<figure class="image-captions-figure">${imgHtml}<figcaption class="image-captions-caption">${md.utils.escapeHtml(cleanCaption)}</figcaption></figure>`;
  };
}
function userEleventySetup(eleventyConfig) {
  // The eleventyConfig parameter stands for the the config instantiated in /.eleventy.js.
  // Feel free to add any plugin you want here instead of /.eleventy.js
  // 1. Custom Luxon date filter
    eleventyConfig.addFilter("date", function (dateVal, format = "cccc, d MMMM yyyy HH:mm") {
      if (!dateVal) return "";
      const parsed = dateVal instanceof Date
        ? DateTime.fromJSDate(dateVal, {zone: "Asia/Makassar"})
        : DateTime.fromISO(String(dateVal), {zone: "Asia/Makassar"});

      return parsed.isValid
        ? parsed.setLocale("id").toFormat(format)
        : String(dateVal);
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

    //3. Rescue captions on inlined SVGs where Digital Garden put the caption into width"
  eleventyConfig.addTransform("svgCaptions", function (content, outputPath) {
    if (!outputPath || !outputPath.endsWith(".html")) return content;

    return content.replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, (svgBlock) => {
      const widthMatch = svgBlock.match(/\bwidth="([^"]+)"/i);
      if (!widthMatch) return svgBlock;

      const rawWidth = widthMatch[1].trim();
      // If width is a valid numeric/CSS dimension, leave it alone
      if (/^\d+(\.\d+)?(px|mm|cm|in|pt|pc|em|rem|%)?$/i.test(rawWidth)) {
        return svgBlock;
      }

      // Otherwise, Digital Garden put the caption text itu width
      const cleanCaption = rawWidth.replace(/\|\d+(x\d+)?$/, "").trim();
      const cleanedSvg = svgBlock.replace(/\s*\bwidth="[^"]+"/i, "");

      return `<figure class="image-captions-figure">${cleanedSvg}<figcaption class="image-captions-caption">${cleanCaption}</figcaption></figure>`;

    });
  });

    //4. Wrap Arabic text in spans, and right-align all-Arabic paragraphs
        eleventyConfig.addTransform("arabicTypography", function (content, outputPath) {
          if (!outputPath || !outputPath.endsWith(".html")) return content;

          const AR = "\\u0600-\\u06FF\\u0750-\\u077F\\u08A0-\\u08FF\\uFB50-\\uFDFF\\uFE70-\\uFEFF";
          const hasArabic = new RegExp(`[${AR}]`);
          const ENTITY = "&(?:quot|apos|laquo|raquo|ldquo|rdquo|lsquo|rsquo|ndash|mdash|hellip|nbsp|#\\d+|#x[\\da-fA-F]+);";
          const PUNCT = `[.,:;!?"'()\\[\\]{}/0-9\\u2013\\u2014\\u00AB\\u00BB\\u201C\\u201D\\2018\\u2019-]`

          //  Step 1: Mark all-Arabic pargraph first (strip both HTML tags and HTML entities before checking for latin letters)
          const withBlocks = content.replace(/<p>([\s\S]*?)<\/p>/gi, (match, inner) => {
            const plain = inner
              .replace(/<[^>]+>/g, "")
              .replace(/&(?:#\d+|#x[\da-fA-F]+|[a-zA-z]+);/g, "")
              .trim();
            return hasArabic.test(plain) && !/[A-Za-z]/.test(plain)
              ? `<p class="arabic-block" lang="ar" dir="rtl">${inner}</p>`
              : match;
          });

          // Step 2: Wrap inline Arabic runs inside mixed paragraphs (allowing punctuation & entities between Arabic words)
          const arabicRun = new RegExp(
            `[${AR}](?:(?:[${AR}\\s\\u200C\\u200D]|${PUNCT}|${ENTITY})*[${AR}])?`,
            "g"
          );

          // Skip already-marked arabic-block paragraphs, special tags,and all HTML tags
          const skipTags = ["head", "svg", "script", "style", "code", "pre", "textarea"].join("|");
          const skip = new RegExp(
            `(<p class="arabic-block"[^>]*>[\\s\\S]*?</p>|<(${skipTags})\\b[\\s\\S]*?</\\2>|<[^>]+>)`,
            "gi"
          );

          let out = "";
          let last = 0;
          for (const m of withBlocks.matchAll(skip)) {
            const text = withBlocks.slice(last, m.index);
            out += hasArabic.test(text)
              ? text.replace(arabicRun, '<span class="arabic-text" lang="ar" dir="rtl">$&</span>')
              : text;
            out += m[0];
            last = m.index + m[0].length;
          }
          out += withBlocks.slice(last);

          return out;
      });
}
exports.userMarkdownSetup = userMarkdownSetup;
exports.userEleventySetup = userEleventySetup;
