/** @type {import('./_venera_.js')} */
class Bilimanga extends ComicSource {
  name = "哔哩哔哩漫画";
  key = "bilimanga";
  version = "1.0.1";
  minAppVersion = "1.6.0";
  url = "https://cdn.jsdelivr.net/gh/weihanlong267-spec/Venera-Next-sources@main/bilimanga.js";

  settings = {
    domains: {
      title: "选择域名",
      type: "select",
      options: [
        { value: "https://www.bilimanga.net", text: "https://www.bilimanga.net (嗶哩漫畫)" }
      ],
      default: "https://www.bilimanga.net"
    }
  };

  get baseUrl() {
    return this.loadSetting("domains") || "https://www.bilimanga.net";
  }

  get headers() {
    return {
      "User-Agent": "Mozilla/5.0 (Linux; Android 10; SM-G975F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
      "Referer": this.baseUrl + "/"
    };
  }

  fixUrl(u) {
    if (!u) return "";
    if (u.startsWith("http")) return u;
    if (u.startsWith("//")) return "https:" + u;
    return this.baseUrl.replace(/\/$/, "") + "/" + u.replace(/^\//, "");
  }

  parseComic(item) {
    const link = item.querySelector("a");
    if (!link) return null;
    const href = link.attributes.href || "";
    const id = href.split("/").pop().replace(".html", "");
    if (!id || !/^\d+$/.test(id)) return null;
    const title = item.querySelector(".module-slide-caption")?.text?.trim()
      || item.querySelector("img")?.attributes?.alt?.trim()
      || item.querySelector(".book-title")?.text?.trim()
      || link.text.trim();
    const img = item.querySelector("img");
    let cover = "";
    if (img) {
      const dataSrc = img.attributes["data-src"] || "";
      const src = img.attributes["src"] || "";
      if (dataSrc && !dataSrc.endsWith(".svg")) cover = dataSrc;
      else if (src && !src.endsWith(".svg")) cover = src;
    }
    const author = (item.querySelector(".module-slide-author .gray")?.text?.trim()
      || item.querySelector(".book-author")?.text?.trim() || "")
      .replace(/^作者[:：]\s*/, "");
    if (!title) return null;
    return new Comic({ id, title, subTitle: author, cover: this.fixUrl(cover), tags: [], description: "" });
  }

  parseHome(doc) {
    const items = doc.querySelectorAll(".module-slide-li");
    return items.map(e => this.parseComic(e)).filter(Boolean);
  }

  // 首页各模块（勇者新推/排行榜/熱門推薦/人氣完本…）都是 module-slide-li 结构
  ranking = {
    options: ["排行榜", "熱門推薦", "人氣完本", "勇者新推", "新書搶鮮"],
    load: async (option, page) => {
      if (page > 1) return { comics: [], maxPage: 1 }; // 站点首页即全量，无翻页
      const res = await Network.get(this.baseUrl + "/", this.headers);
      if (res.status !== 200) throw `加载失败: ${res.status}`;
      const doc = new HtmlDocument(res.body);
      let comics = this.parseHome(doc);
      if (option) {
        // 按模块标题文字定位对应 div.module，取其内部条目
        let mods = [];
        try { mods = doc.querySelectorAll("div.module") || []; } catch (e) { mods = []; }
        for (const m of mods) {
          let mtext = "";
          try { mtext = m.text || ""; } catch (e) { mtext = ""; }
          if (mtext.indexOf(option) < 0) continue;
          let sub = [];
          try { sub = m.querySelectorAll(".module-slide-li") || []; } catch (e) { sub = []; }
          const parsed = sub.map(e => this.parseComic(e)).filter(Boolean);
          if (parsed.length > 0) { comics = parsed; break; }
        }
      }
      return { comics, maxPage: 1 };
    }
  };

  explore = [{
    title: "哔哩哔哩漫画",
    type: "multiPartPage",
    load: async (page) => {
      if (page > 1) return {};
      const res = await Network.get(this.baseUrl + "/", this.headers);
      if (res.status !== 200) throw `加载失败: ${res.status}`;
      const doc = new HtmlDocument(res.body);
      const comics = this.parseHome(doc);
      return comics.length > 0 ? { "推荐漫画": comics } : {};
    }
  }];

  category = null;

  search = {
    load: async (keyword, options, page) => {
      // 搜索结果为 JS 渲染（/search.html?keyword= 静态 HTML 无列表），返回空让其它源顶上
      if (page > 1) return { comics: [], maxPage: 1 };
      return { comics: [], maxPage: 1 };
    }
  };

  comic = {
    loadInfo: async (id) => {
      const url = `${this.baseUrl}/detail/${id}.html`;
      const res = await Network.get(url, this.headers);
      if (res.status !== 200) throw `详情加载失败: ${res.status}`;
      const doc = new HtmlDocument(res.body);
      const title = doc.querySelector(".book-title")?.text?.trim()
        || doc.querySelector("h1, h2, h3")?.text?.trim() || id;
      let cover = "";
      for (const sel of ["img.book-cover", ".book-cover img", "img.book-cover-blur"]) {
        const img = doc.querySelector(sel);
        const src = img?.attributes?.["data-src"] || img?.attributes?.src || "";
        if (src && !src.endsWith(".svg")) { cover = src; break; }
      }
      const author = (doc.querySelector(".book-author, .author")?.text?.trim() || "")
        .replace(/^作者[:：]\s*/, "");
      const description = doc.querySelector(".book-summary")?.text?.trim() || "";
      const status = doc.querySelector(".book-status")?.text?.trim() || "";
      const chapters = new Map();
      // 章节列表在 /read/{id}/catalog（detail 页只有卷入口）
      try {
        const cr = await Network.get(`${this.baseUrl}/read/${id}/catalog`, this.headers);
        if (cr.status === 200) {
          const cdoc = new HtmlDocument(cr.body);
          let links = [];
          try { links = cdoc.querySelectorAll(".volume-chapters a, a.chapter-li-a") || []; } catch (e) { links = []; }
          for (const link of links) {
            const href = link.attributes.href || "";
            const m = href.match(/\/read\/\d+\/(\d+)\.html/);
            const ctitle = (link.querySelector(".chapter-index")?.text || link.text || "").trim();
            if (m && ctitle && !chapters.has(m[1])) chapters.set(m[1], ctitle);
          }
        }
      } catch (e) { /* 章节加载失败不拦详情页 */ }
      return new ComicDetails({
        title, cover: this.fixUrl(cover),
        description, tags: { 作者: [author], 状态: [status] },
        chapters, updateTime: ""
      });
    },

    loadEp: async (comicId, epId) => {
      const url = `${this.baseUrl}/read/${comicId}/${epId}.html`;
      const res = await Network.get(url, this.headers);
      if (res.status !== 200) throw `章节加载失败: ${res.status}`;
      const doc = new HtmlDocument(res.body);
      let images = [];
      let imgNodes = [];
      try { imgNodes = doc.querySelectorAll("#acontentz img, img.imagecontent") || []; } catch (e) { imgNodes = []; }
      for (const img of imgNodes) {
        const src = img.attributes["data-src"] || img.attributes["data-original"] || img.attributes["src"] || "";
        if (src && !src.endsWith(".svg")) images.push(this.fixUrl(src));
      }
      if (images.length === 0) {
        // 图片由 JS 队列加载，静态 HTML 无 img → 尝试 avif 直链模式（连续 2 页 404 即停）
        let miss = 0;
        for (let p = 1; p <= 20; p++) {
          const pu = `${this.baseUrl}/read/${comicId}/${epId}/${p}.avif`;
          const pr = await Network.get(pu, this.headers);
          if (pr.status === 200) { images.push(pu); miss = 0; }
          else { miss++; if (miss >= 2) break; }
        }
      }
      if (images.length === 0) throw "章节图片加载失败";
      return { images };
    }
  };
}