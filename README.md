# Rankuva – On-Page SEO Checker

A free Chrome extension that checks the on-page SEO of any page and tells you what to fix first. It was called FixList until version 1.2.3, and the store shows that name until version 1.3 is out.

**[Install Rankuva from the Chrome Web Store](https://chromewebstore.google.com/detail/pcmcmojnfpbcghjekicjbaobmmajoooi)**

- **Summary:** title, description, canonical, headings and other page details, score, whether anything blocks Google from indexing the page, a button to check it in Google, keyword check and the top 5 fixes
- **Snippet:** edit the title and description with a live preview and length counter
- **Content:** headings (copy or CSV download), word count for the main content and the whole page, most used two-word and three-word phrases
- **Images:** missing and empty alt text, broken and oversized images, images without width and height, the full image list with a CSV download
- **Links:** internal, external and nofollow links, weak or empty link text, with a CSV download
- **Technical:** indexing, canonical, robots.txt, sitemap, mobile viewport, hreflang and more
- **Speed:** LCP, CLS, FCP and server response for your own visit, the biggest item, and the files that hold up the page
- **Schema:** every schema type, with the fields Google requires and recommends, and the code to copy
- **Local:** name, phone, address, hours, map and profiles, on the page and in the schema, and the location in the title, H1 and description
- **Social:** how the page looks when it is shared, and the size of the sharing image
- **PDF report:** a client report with your own name and logo, as a simple report or a full one (with schema, social tags, headings, links and images)

No login, no paid plan, no tracking. Checks run in your browser. See [PRIVACY.md](PRIVACY.md).

These pictures are from version 1.2.3.

![The extension showing the page details](store/screenshot-1.png)

![The extension showing the top 5 fixes](store/screenshot-2.png)

## Install from this folder (for developers)

Most people should use the [Chrome Web Store](https://chromewebstore.google.com/detail/pcmcmojnfpbcghjekicjbaobmmajoooi) instead.

1. Open `chrome://extensions` in Chrome (version 116 or newer).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and choose the `extension` folder.
4. Open a web page and click the Rankuva icon. Click **Keep open** to move Rankuva to the side panel.

## Permissions

| Permission | Why |
|---|---|
| `activeTab` | Read a page only after you click the icon |
| `scripting` | Run the check on that page |
| `sidePanel` | Show the panel |
| `storage` | Save your report details on your computer |

## Good to know

The score is a guide, not a Google score. The Google preview is approximate.

## For developers

There is no build step. The rules are in `extension/checks.js`. Run the tests with `node --test tests/checks.test.js`.

## Author and license

Made by [Fakhrul Islam Noori](https://fakhrulislamnoori.com/). Released under the [MIT License](LICENSE).
