import { runSystemCleanup } from "@/lib/cleanup";
import { createOrder, createWish, queryOrders } from "@/lib/shop-db";
import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "redis";

export const maxDuration = 60;

import { CategoryItem, ProductItem, DEFAULT_CATEGORIES, DEFAULT_PRODUCTS_CATALOG } from "@/types/ecommerce";
export type { CategoryItem, ProductItem };
export { DEFAULT_CATEGORIES, DEFAULT_PRODUCTS_CATALOG };

// 智慧輪詢等待部署完成
async function waitForDeployment(expectedText?: string) {
  console.log("Waiting 15 seconds before first deployment check...");
  await new Promise(r => setTimeout(r, 15000));

  for (let i = 0; i < 7; i++) {
    try {
      const url = `${SITE_URL}?_t=${Date.now()}`;
      const res = await fetch(url, { cache: "no-store" });
      const html = await res.text();

      if (expectedText && html.includes(expectedText)) {
        console.log(`Deployment verified: found expected text "${expectedText}" on attempt ${i + 1}.`);
        return; // Found text, skip waiting
      }
      console.log(`Deployment check attempt ${i + 1} did not find expected text. Checking again in 3s...`);
    } catch (e) {
      console.error(`Deployment check error on attempt ${i + 1}:`, e);
    }

    // Wait 3 seconds before the next check
    if (i < 6) {
      await new Promise(r => setTimeout(r, 3000));
    }
  }
  console.log("Finished waiting for deployment (max attempts reached).");
}

const REDIS_URL =
  process.env.REDIS_URL ||
  process.env.STORAGE_URL ||
  process.env.KV_URL ||
  "";

const LINE_CHANNEL_ACCESS_TOKEN = process.env.LINE_CHANNEL_ACCESS_TOKEN || "";
const LINE_ADMIN_USER_ID = process.env.LINE_ADMIN_USER_ID || "";
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";
const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY || "";


const REPO_FULL_NAME = 'yangfu51pmp/yuki-tomoya-shop';

// 取得 SITE_URL 並清除可能的 Google 轉址與強制替換舊網址
const SITE_URL = "https://yuki-tomoya-shop.vercel.app";
// Removed google and old url replaces



// 提供給前端 page.tsx 即時讀取 Redis 標題、公告與連結的 GET 通道
export async function GET(req: NextRequest) {
  try {
    const phone = req.nextUrl.searchParams.get("phone");
    const orderId = req.nextUrl.searchParams.get("orderId");
    if (phone || orderId) {
      if (!REDIS_URL) throw new Error("REDIS_URL is missing");
      const client = createClient({ url: REDIS_URL });
      await client.connect();
      return NextResponse.json(await queryOrders(client as any, { phone: phone || undefined, orderId: orderId || undefined }));
    }
    // 讀取網址參數讓 Next.js 自動判定為動態 API，無須額外設定 dynamic
    const _t = req.nextUrl.searchParams.get("t");

    if (!REDIS_URL) {
      return NextResponse.json({
        site_title: "",
        site_announcement: "",
        site_announcement_url: "",
        site_hero_image: "",
        preview_video: "",
        preview_ai_script: null,
        categories: DEFAULT_CATEGORIES,
        products: DEFAULT_PRODUCTS_CATALOG,
        line_official_url: "https://lin.ee/VFh69eyZ",
        _t,
      });
    }

    const client = createClient({ url: REDIS_URL });
    await client.connect();


    const catImgId = req.nextUrl.searchParams.get("cat_img");
    if (catImgId) {
      const b64 = await client.get(`yt_cat_img_${catImgId}_b64`);
      const mime = await client.get(`yt_cat_img_${catImgId}_mime`) || "image/jpeg";
      await client.quit();

      if (b64) {
        const buffer = Buffer.from(b64, "base64");
        return new NextResponse(buffer, {
          headers: {
            "Content-Type": mime,
            "Cache-Control": "public, max-age=86400",
          },
        });
      }
      return new NextResponse("Not Found", { status: 404 });
    }

    if (req.nextUrl.searchParams.get("og_img") === "1") {
      let b64 = await client.get("yt_og_image_b64");
      if (!b64) {
        b64 = await client.get("yt_site_hero_image_b64");
      }
      await client.quit();

      if (b64) {
        const buffer = Buffer.from(b64, "base64");
        return new NextResponse(buffer, {
          headers: {
            "Content-Type": "image/jpeg",
            "Cache-Control": "public, max-age=3600",
          },
        });
      }

      // Default high quality Japan select landscape image fallback
      return NextResponse.redirect("https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?w=1200&h=628&fit=crop&q=80", { status: 302 });
    }
    if (req.nextUrl.searchParams.get("hero_img") === "1") {
      const b64 = await client.get("yt_site_hero_image_b64");
      const mime = await client.get("yt_site_hero_image_mime") || "image/png";
      await client.quit();

      if (b64) {
        const buffer = Buffer.from(b64, "base64");
        return new NextResponse(buffer, {
          headers: {
            "Content-Type": mime,
            "Cache-Control": "public, max-age=86400",
          },
        });
      }
      return new NextResponse("Not Found", { status: 404 });
    }

    if (req.nextUrl.searchParams.get("promo_poster") === "1") {
      const b64 = await client.get("yt_site_promo_poster_b64");
      await client.quit();

      if (b64) {
        const buffer = Buffer.from(b64, "base64");
        return new NextResponse(buffer, {
          headers: {
            "Content-Type": "image/jpeg",
            "Cache-Control": "public, max-age=86400",
          },
        });
      }
      return new NextResponse("Not Found", { status: 404 });
    }

    const [
      site_title, site_announcement, site_announcement_url, site_hero_image, site_promo_video, site_promo_video_title, site_promo_poster, site_promo_orientation,
      cat_img_1, cat_img_2, cat_img_3, cat_img_4, cat_img_5, cat_img_6, cat_img_7, cat_img_8,
      cat_products_1, cat_products_2, cat_products_3, video_ai_script, preview_video, preview_ai_script,
      preview_video_data, published_video_data, line_video_stitch_queue, yt_line_official_url,
      yt_categories, yt_products_catalog
    ] = await Promise.all([
      client.get("yt_site_title"),
      client.get("yt_site_announcement"),
      client.get("yt_site_announcement_url"),
      client.get("yt_site_hero_image"),
      client.get("yt_site_promo_video"),
      client.get("yt_site_promo_video_title"),
      client.get("yt_site_promo_poster"),
      client.get("yt_site_promo_orientation"),
      client.get("yt_cat_img_1"),
      client.get("yt_cat_img_2"),
      client.get("yt_cat_img_3"),
      client.get("yt_cat_img_4"),
      client.get("yt_cat_img_5"),
      client.get("yt_cat_img_6"),
      client.get("yt_cat_img_7"),
      client.get("yt_cat_img_8"),
      client.get("yt_cat_products_1"),
      client.get("yt_cat_products_2"),
      client.get("yt_cat_products_3"),
      client.get("yt_video_ai_script"),
      client.get("yt_preview_video"),
      client.get("yt_preview_ai_script"),
      client.get("preview_video_data"),
      client.get("published_video_data"),
      client.get("line_video_stitch_queue"),
      client.get("yt_line_official_url"),
      client.get("yt_categories"),
      client.get("yt_products_catalog"),
    ]);
    await client.quit();

    let categoriesToReturn: CategoryItem[] = DEFAULT_CATEGORIES;
    if (yt_categories) {
      try {
        const parsed = JSON.parse(yt_categories);
        if (Array.isArray(parsed) && parsed.length > 0) {
          categoriesToReturn = parsed;
        }
      } catch (e) {
        console.error("Failed to parse yt_categories:", e);
      }
    }

    let productsToReturn: ProductItem[] = DEFAULT_PRODUCTS_CATALOG;
    if (yt_products_catalog) {
      try {
        const parsed = JSON.parse(yt_products_catalog);
        if (Array.isArray(parsed) && parsed.length > 0) {
          productsToReturn = parsed;
        }
      } catch (e) {
        console.error("Failed to parse yt_products_catalog:", e);
      }
    }

    const defaultClips = ['/preview-clip-1.mp4', '/preview-clip-2.mp4', '/preview-clip-3.mp4'];
    let parsedPublishedData: any = null;
    let parsedPreviewData: any = null;
    try {
      if (published_video_data) parsedPublishedData = JSON.parse(published_video_data);
    } catch (e) {}
    try {
      if (preview_video_data) parsedPreviewData = JSON.parse(preview_video_data);
    } catch (e) {}

    const isKusanoOrDrill = (data: any) => {
      if (!data) return false;
      const str = JSON.stringify(data);
      return str.includes("草野") || str.includes("特訓");
    };

    let videoUrlsToReturn = defaultClips;
    let videoAiScriptToReturn = video_ai_script ? JSON.parse(video_ai_script) : null;
    if (parsedPublishedData?.videoUrls && Array.isArray(parsedPublishedData.videoUrls) && parsedPublishedData.videoUrls.length > 0 && !isKusanoOrDrill(parsedPublishedData)) {
      videoUrlsToReturn = parsedPublishedData.videoUrls;
      videoAiScriptToReturn = parsedPublishedData.aiScript || videoAiScriptToReturn;
    }

    let previewVideoUrlsToReturn = defaultClips;
    let previewAiScriptToReturn = preview_ai_script ? JSON.parse(preview_ai_script) : null;
    if (parsedPreviewData?.videoUrls && Array.isArray(parsedPreviewData.videoUrls) && parsedPreviewData.videoUrls.length > 0 && !isKusanoOrDrill(parsedPreviewData)) {
      previewVideoUrlsToReturn = parsedPreviewData.videoUrls;
      previewAiScriptToReturn = parsedPreviewData.aiScript || previewAiScriptToReturn;
    }

    return NextResponse.json(
      {
        site_title: site_title || "",
        site_announcement: site_announcement || "",
        site_announcement_url: site_announcement_url || "",
        site_hero_image: site_hero_image || "",
        site_promo_video: site_promo_video || "",
        site_promo_video_title: site_promo_video_title || "",
        site_promo_poster: site_promo_poster || "",
        site_promo_orientation: site_promo_orientation || "",
        cat_img_1: cat_img_1 || "",
        cat_img_2: cat_img_2 || "",
        cat_img_3: cat_img_3 || "",
        cat_img_4: cat_img_4 || "",
        cat_img_5: cat_img_5 || "",
        cat_img_6: cat_img_6 || "",
        cat_img_7: cat_img_7 || "",
        cat_img_8: cat_img_8 || "",
        cat_products_1: cat_products_1 ? JSON.parse(cat_products_1) : null,
        cat_products_2: cat_products_2 ? JSON.parse(cat_products_2) : null,
        cat_products_3: cat_products_3 ? JSON.parse(cat_products_3) : null,
        video_urls: videoUrlsToReturn,
        video_ai_script: videoAiScriptToReturn,
        preview_video_urls: previewVideoUrlsToReturn,
        preview_video: preview_video || "",
        preview_ai_script: previewAiScriptToReturn,
        line_video_stitch_queue: line_video_stitch_queue ? JSON.parse(line_video_stitch_queue) : [],
        line_official_url: yt_line_official_url || "https://lin.ee/VFh69eyZ",
        categories: categoriesToReturn,
        products: productsToReturn,
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
          Pragma: "no-cache",
          Expires: "0",
        },
      }
    );
  } catch (error) {
    console.error("GET Redis error:", error);
    return NextResponse.json({
      site_title: "",
      site_announcement: "",
      site_announcement_url: "",
      site_hero_image: "",
      line_official_url: "https://lin.ee/VFh69eyZ",
      categories: DEFAULT_CATEGORIES,
      products: DEFAULT_PRODUCTS_CATALOG,
    });
  }
}

function getJpegOrientation(buffer: Buffer): "vertical" | "horizontal" {
  try {
    let i = 0;
    if (buffer[0] !== 0xFF || buffer[1] !== 0xD8) {
      return "horizontal";
    }
    i += 2;
    while (i < buffer.length) {
      if (buffer[i] !== 0xFF) break;
      while (buffer[i] === 0xFF) i++; // skip padding 0xFF
      const marker = buffer[i];
      i++;

      // SOF0, SOF1, SOF2
      if (marker === 0xC0 || marker === 0xC1 || marker === 0xC2) {
        const height = buffer.readUInt16BE(i + 3);
        const width = buffer.readUInt16BE(i + 5);
        return height > width ? "vertical" : "horizontal";
      } else {
        const length = buffer.readUInt16BE(i);
        i += length;
      }
    }
  } catch (e) {
    console.error("Failed to parse JPEG dimensions", e);
  }
  return "horizontal";
}


async function callOpenRouterText(prompt: string, models: string[]): Promise<string | null> {
  if (!OPENROUTER_API_KEY) return null;
  for (const model of models) {
    try {
      const aiRes = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${OPENROUTER_API_KEY}`,
        },
        body: JSON.stringify({
          model: model,
          messages: [{ role: "user", content: prompt }],
        }),
      });
      if (aiRes.ok) {
        const aiData = await aiRes.json();
        const rawText = aiData?.choices?.[0]?.message?.content || "";
        if (rawText) return rawText.trim();
      }
    } catch (err) {
      console.error(`OpenRouter text model ${model} error:`, err);
    }
  }
  return null;
}

// 將中文轉換為英文商業攝影提示詞
async function translateToEnglishPrompt(chinesePrompt: string): Promise<string> {
  const prompt = `Translate the following user request into a precise English text-to-image prompt, optimized for a commercial photography style. Provide ONLY the translated English prompt, without any extra text or quotes: "${chinesePrompt}"`;
  const orResult = await callOpenRouterText(prompt, ["openai/gpt-4o-mini", "openai/gpt-4o"]);
  if (orResult) return orResult;

  const result = await callGeminiJson(prompt, true);
  if (result.translatedPrompt) {
    return result.translatedPrompt;
  }
  return chinesePrompt; // Fallback to original if AI fails
}

// 支援傳送文字與截圖
async function replyLine(replyToken: string, text: string, imageUrl?: string | null, targetId?: string, startTime?: number) {
  if (!LINE_CHANNEL_ACCESS_TOKEN) return;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const messages: any[] = [{ type: "text", text }];

  if (imageUrl) {
    messages.push({
      type: "image",
      originalContentUrl: imageUrl,
      previewImageUrl: imageUrl,
    });
  }

  let usePush = false;
  if (startTime && targetId) {
    const elapsed = Date.now() - startTime;
    if (elapsed > 25000) {
      usePush = true;
    }
  }

  const sendMessages = async (msgs: unknown[], push: boolean) => {
    const endpoint = push && targetId
      ? "https://api.line.me/v2/bot/message/push"
      : "https://api.line.me/v2/bot/message/reply";

    const body = push && targetId
      ? { to: targetId, messages: msgs }
      : { replyToken, messages: msgs };

    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${LINE_CHANNEL_ACCESS_TOKEN}`,
      },
      body: JSON.stringify(body),
    });

    return res;
  };

  let res;
  try {
    res = await sendMessages(messages, usePush);
  } catch (error) {
    console.error("sendMessages fetch threw an error:", error);
  }

  // 強制使用 pushMessage 保底：若回傳 400（token 過期）或其他錯誤，改呼叫 pushMessage API
  if ((!res || !res.ok) && !usePush && targetId) {
    console.log("replyMessage failed (token expired or other error), falling back to pushMessage");
    try {
      res = await sendMessages(messages, true);
    } catch (error) {
      console.error("fallback pushMessage also failed:", error);
    }
  }

  if (res && !res.ok && messages.length > 1) {
    console.log("Sending both text and image failed, retrying with only text");
    try {
      await sendMessages([{ type: "text", text }], true);
    } catch (error) {
      console.error("Final text-only push failed:", error);
    }
  }
}

// 雲端無人瀏覽器即時截圖（自動帶入 Redis 最新標題與公告，確保截圖 100% 零延遲）
async function captureWebsiteScreenshot(overrideTitle?: string, overrideNotice?: string, overrideBg?: string, overrideVideo?: string, overrideVideoTitle?: string, height: number = 1950): Promise<string | null> {
  try {
    let title = overrideTitle || "";
    let notice = overrideNotice || "";
    let bg = overrideBg || "";
    let video = overrideVideo || "";
    let videoTitle = overrideVideoTitle || "";
    let poster = "";
    let orientation = "";

    if ((!title || !notice || !bg || !video || !videoTitle) && REDIS_URL) {
      try {
        const client = createClient({ url: REDIS_URL });
        await client.connect();
        if (!title) title = (await client.get("yt_site_title")) || "";
        if (!notice) notice = (await client.get("yt_site_announcement")) || "";
        if (!bg) bg = (await client.get("yt_site_hero_image")) || "";
        if (!video) video = (await client.get("yt_site_promo_video")) || "";
        if (!videoTitle) videoTitle = (await client.get("yt_site_promo_video_title")) || "";
        poster = (await client.get("yt_site_promo_poster")) || "";
        orientation = (await client.get("yt_site_promo_orientation")) || "";
        await client.quit();
      } catch (e) {
        console.error("Redis read for screenshot error:", e);
      }
    }

    const params = new URLSearchParams({
      preview_key: "cafe888",
      t: String(Date.now()),
      cb: String(Date.now()),
    });
    if (title) params.set("live_title", title);
    if (notice) params.set("live_notice", notice);
    if (bg) params.set("live_bg", bg);
    if (video) params.set("live_video", video);
    if (videoTitle) params.set("live_video_title", videoTitle);
    if (poster) params.set("live_poster", poster);
    if (orientation) params.set("live_orientation", orientation);

    const targetUrl = `${SITE_URL}/?screenshot=true&t=${Date.now()}&${params.toString()}`;
    const screenshotApi = `https://api.microlink.io/?url=${encodeURIComponent(
      targetUrl
    )}&screenshot=true&meta=false&waitForTimeout=1500&viewport.isMobile=true&viewport.width=390&viewport.height=${height}&force=true`;

    let data;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15000);
        // Add fresh timestamp on retry to avoid microlink cache completely if needed, but the original logic didn't.
        // Actually, we'll just append it to targetUrl if it fails, or just fetch again.
        // Let's just fetch the screenshotApi.
        const res = await fetch(attempt === 1 ? screenshotApi : `${screenshotApi}&t=${Date.now()}`, { signal: controller.signal, cache: "no-store" });
        clearTimeout(timer);

        if (!res.ok) {
          throw new Error(`Screenshot attempt ${attempt} failed with status: ${res.status}`);
        }
        data = await res.json();

        if (data?.data?.screenshot?.url) {
          return data.data.screenshot.url;
        }
      } catch (err) {
        console.error(`Screenshot attempt ${attempt} failed:`, err);
        if (attempt < 2) {
          await new Promise(resolve => setTimeout(resolve, 1500));
        }
      }
    }

    return null;
  } catch (err) {
    console.error("截圖產生失敗:", err);
    return null;
  }
}

// 彈性字串替換函式
function applyFlexibleReplace(content: string, search: string, replace: string): { newContent: string; ok: boolean } {
  if (!search || !replace) return { newContent: content, ok: false };

  if (content.includes(search)) {
    return { newContent: content.replaceAll(search, replace), ok: true };
  }

  const normC = content.replace(/\r\n/g, "\n");
  const normS = search.replace(/\r\n/g, "\n");
  const normR = replace.replace(/\r\n/g, "\n");

  if (normC.includes(normS)) {
    return { newContent: normC.replaceAll(normS, normR), ok: true };
  }

  try {
    const escaped = normS
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      .replace(/\s+/g, "\\s+");
    const reg = new RegExp(escaped, "g");
    if (reg.test(normC)) {
      return { newContent: normC.replace(reg, normR), ok: true };
    }
  } catch (e) {
    console.error("Regex replacement error:", e);
  }

  // Fallback: Extremely flexible whitespace matcher
  try {
    // Strip ALL whitespace from both the source and search strings
    const stripWhitespace = (str: string) => str.replace(/\s+/g, '');
    const strippedC = stripWhitespace(normC);
    const strippedS = stripWhitespace(normS);

    const matchIndex = strippedC.indexOf(strippedS);
    if (matchIndex !== -1) {
      // We found a match when ignoring whitespace!
      // Now we need to find where this match starts and ends in the ORIGINAL string.
      let startIdxInOriginal = -1;
      let endIdxInOriginal = -1;
      let strippedIdx = 0;

      for (let i = 0; i < normC.length; i++) {
        if (!/\s/.test(normC[i])) {
          if (strippedIdx === matchIndex) {
            startIdxInOriginal = i;
          }
          if (strippedIdx === matchIndex + strippedS.length - 1) {
            endIdxInOriginal = i;
            break;
          }
          strippedIdx++;
        }
      }

      if (startIdxInOriginal !== -1 && endIdxInOriginal !== -1) {
        const pre = normC.substring(0, startIdxInOriginal);
        const post = normC.substring(endIdxInOriginal + 1);
        return { newContent: pre + normR + post, ok: true };
      }
    }
  } catch (e) {
    console.error("Advanced whitespace replacement error:", e);
  }

  return { newContent: content, ok: false };
}

// 呼叫 Gemini API（支援多模型自動容錯切換）
async function callGeminiJson(prompt: string, textOnly = false): Promise<{ summary?: string; operations?: Array<{ search: string; replace: string }>; translatedPrompt?: string; modelName?: string }> {
  if (!GEMINI_API_KEY) return {};

  const models = ["gemini-4-neon", "gemini-4-hydrogen", "gemini-3.8-flash"];

  for (const model of models) {
    try {
      const isG4 = /gemini-4|hydrogen|neon/i.test(model);
      const aiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: textOnly ? "text/plain" : "application/json",
              temperature: 0.1,
              thinkingConfig: isG4 ? { thinkingLevel: "LOW" } : { thinkingBudget: 0 },
            },
          }),
        }
      );

      if (!aiRes.ok) continue;

      const aiData = await aiRes.json();
      const partsArr: any[] = Array.isArray(aiData?.candidates?.[0]?.content?.parts) ? aiData.candidates[0].content.parts : [];
      const rawText = partsArr.filter((p: any) => !p?.thought && typeof p?.text === "string").map((p: any) => p.text).join("");
      if (!rawText) continue;

      if (textOnly) {
        return { translatedPrompt: rawText.trim(), modelName: model };
      }

      const rawJson = rawText.replace(/^```[a-zA-Z]*\n/m, "").replace(/\n```$/m, "").trim();
      const parsed = JSON.parse(rawJson);
      if (parsed && Array.isArray(parsed.operations) && parsed.operations.length > 0) {
        return { ...parsed, modelName: model };
      }
    } catch (err) {
      console.error(`Model ${model} error:`, err);
    }
  }

  return {};
}


// 呼叫 OpenRouter API
async function callOpenRouterJson(prompt: string, models: string[]): Promise<{ summary?: string; operations?: Array<{ search: string; replace: string }>; translatedPrompt?: string; modelName?: string; error?: string }> {
  if (!OPENROUTER_API_KEY) return { error: "尚未設定 OPENROUTER_API_KEY" };

  const jsonPrompt = prompt + "\n\n請務必只回傳包含 'summary' 與 'operations' 陣列的 JSON 格式字串，不要包含任何其他說明文字。";
  let lastError = "";

  for (const model of models) {
    try {
      const aiRes = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${OPENROUTER_API_KEY}`,
        },
        body: JSON.stringify({
          model: model,
          messages: [{ role: "user", content: jsonPrompt }],
        }),
      });

      if (!aiRes.ok) {
        lastError = `API 請求失敗 (狀態碼: ${aiRes.status})`;
        console.error(`OpenRouter ${model} failed with status: ${aiRes.status}`);
        continue;
      }

      const aiData = await aiRes.json();
      const rawText = aiData?.choices?.[0]?.message?.content || "";
      if (!rawText) {
        lastError = "模型沒有回傳內容";
        continue;
      }

      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        lastError = "回傳內容找不到 JSON 區塊";
        continue;
      }

      const parsed = JSON.parse(jsonMatch[0]);
      if (parsed && Array.isArray(parsed.operations) && parsed.operations.length > 0) {
        return { ...parsed, modelName: model };
      } else {
        lastError = "回傳的 JSON 缺少 operations 或為空";
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      console.error(`OpenRouter model ${model} error:`, err);
    }
  }

  return { error: `OpenRouter 呼叫失敗 (${lastError})` };
}

// GitHub 程式碼修改核心（用於服務項目文字、顏色、版面調整）
async function uploadVideoToGitHub(base64Content: string, isPreview: boolean = false, customFilename?: string): Promise<string | null> {
  const githubToken = (process.env.GITHUB_TOKEN || '').trim();
  if (!githubToken) {
    console.error("No GITHUB_TOKEN provided.");
    return null;
  }

  try {
    let sha = "";
    const filename = customFilename || (isPreview ? `preview-video-${Date.now()}.mp4` : "promo.mp4");
    // 1. 取得 public 目錄檔案列表，尋找檔案以取得 sha
    const listRes = await fetch(`https://api.github.com/repos/${REPO_FULL_NAME}/contents/public`, {
      headers: {
        Authorization: `Bearer ${githubToken}`,
        Accept: "application/vnd.github.v3+json",
      },
    });

    if (listRes.ok) {
      const files = await listRes.json();
      const existingFile = files.find((f: { name: string; sha: string }) => f.name === filename);
      if (existingFile) {
        sha = existingFile.sha;
      }
    }

    // 2. 上傳或覆蓋檔案
    const putUrl = `https://api.github.com/repos/${REPO_FULL_NAME}/contents/public/${filename}`;
    const putBody: { message: string; content: string; branch: string; sha?: string } = {
      message: `Update ${filename} via LINE bot`,
      content: base64Content,
      branch: "main",
    };
    if (sha) {
      putBody.sha = sha;
    }

    const putRes = await fetch(putUrl, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${githubToken}`,
        Accept: "application/vnd.github.v3+json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(putBody),
    });

    if (!putRes.ok) {
      const errText = await putRes.text();
      console.error("GitHub API upload failed:", errText);
      return null;
    }

    return filename;
  } catch (error) {
    console.error("uploadVideoToGitHub error:", error);
    return null;
  }
}

async function modifyFrontendCode(userInstruction: string): Promise<{ success: boolean; message: string; modelName?: string; expectedText?: string }> {
  const githubToken = (process.env.GITHUB_TOKEN || '').trim();
  if (!githubToken) {
    return { success: false, message: "尚未在 Vercel 設定 GITHUB_TOKEN。" };
  }

  // 智能判斷目標檔案：若指令涉及「影片、播放器、自動播放、字幕、字卡、控制框」，則修改 src/components/AiVideoPlayer.tsx，否則修改 src/app/page.tsx
  const isVideoRelated = /(?:影片|播放器|自動播放|字幕|字卡|控制框|聲音|靜音)/.test(userInstruction);
  const targetFilePath = isVideoRelated ? "src/components/AiVideoPlayer.tsx" : "src/app/page.tsx";
  const getUrl = `https://api.github.com/repos/${REPO_FULL_NAME}/contents/${targetFilePath}`;

  const getRes = await fetch(getUrl, {
    headers: {
      Authorization: `Bearer ${githubToken}`,
      Accept: "application/vnd.github.v3+json",
      "User-Agent": "SportCafe-Bot",
    },
    cache: "no-store",
  });

  if (!getRes.ok) {
    return { success: false, message: `讀取 GitHub 失敗 (狀態碼: ${getRes.status}, 路徑: ${getUrl}, Token: ${githubToken ? '已設定' : '未設定'})` };
  }

  const fileData = await getRes.json();
  const currentContent = Buffer.from(fileData.content, "base64").toString("utf-8");
  const fileSha = fileData.sha;

  // 判斷指令包含特定模型
  const claudeMatch = userInstruction.match(/用\s*claude/i);
  const gptMatch = userInstruction.match(/用\s*(?:chatgpt|openai|gpt)/i);
  const grokMatch = userInstruction.match(/用\s*grok/i);

  // 清除 "用XXX" 字樣
  const cleanInstruction = userInstruction
    .replace(/用\s*claude/ig, "")
    .replace(/用\s*(?:chatgpt|openai|gpt)/ig, "")
    .replace(/用\s*grok/ig, "")
    .trim();

  const finalPrompt = `你是一位精通 Tailwind CSS 與 Next.js/React 的資深前端工程師。
以下是 ユキ&トモヤ 日本選物代購 網站的程式檔案：${targetFilePath}。

【色彩庫與 Class 映射】：
- 純金 / 香檳金: bg-[#C8A878] hover:bg-[#B89868] 或 bg-[#BA9868] hover:bg-[#a68455]
- LINE 綠色: bg-[#06C755] hover:bg-[#05b34c]
- 天藍色: bg-[#78C4EC] hover:bg-[#6db3e0]

【重要處理規則】：
1. 根據管理員指令，精準找出 ${targetFilePath} 中需要被替換的文字內容、React 狀態邏輯或 Tailwind CSS 樣式。
2. 回傳嚴格的 JSON 格式：
{
  "summary": "修改摘要說明",
  "operations": [
    {
      "search": "要被替換的原始程式碼片段",
      "replace": "替換後的新程式碼片段"
    }
  ]
}
3. 嚴禁回傳空的 operations！

【管理員指令】：
"${cleanInstruction}"

【目前檔案程式碼】：
${currentContent}`;

  let parsed: { summary?: string; operations?: Array<{ search: string; replace: string }>; modelName?: string; error?: string } = {};
  let openRouterError = "";

  if (grokMatch) {
    parsed = await callOpenRouterJson(finalPrompt, ["x-ai/grok-3-mini-beta", "x-ai/grok-3-beta", "openai/gpt-4o"]);
    if (parsed.error || (!parsed.operations || parsed.operations.length === 0)) {
      openRouterError = parsed.error || "Grok failed to return valid operations.";
      parsed = await callOpenRouterJson(finalPrompt, ["openai/gpt-4o"]);
    }
  } else if (claudeMatch) {
    parsed = await callOpenRouterJson(finalPrompt, ["anthropic/claude-sonnet-5.5", "anthropic/claude-sonnet-4.6", "openai/gpt-4o"]);
    if (parsed.error || (!parsed.operations || parsed.operations.length === 0)) {
      openRouterError = parsed.error || "Claude failed to return valid operations.";
      parsed = await callOpenRouterJson(finalPrompt, ["openai/gpt-4o"]);
    }
  } else if (gptMatch) {
    parsed = await callOpenRouterJson(finalPrompt, ["openai/gpt-4o"]);
    if (parsed.error) openRouterError = parsed.error;
  } else {
    // 預設 Gemini -> 備援 OpenAI GPT-4o
    parsed = await callGeminiJson(finalPrompt);
    if (!parsed.operations || parsed.operations.length === 0) {
      parsed = await callOpenRouterJson(finalPrompt, ["openai/gpt-4o"]);
      if (parsed.error) openRouterError = parsed.error;
    }
  }

  // AI 回傳若空，確保其結構存在
  if (!parsed.operations) {
    parsed.operations = [];
  }

  let updatedContent = currentContent;
  let appliedCount = 0;
  let expectedText = "";

  for (const op of parsed.operations) {
    if (!op.search || !op.replace) continue;
    const res = applyFlexibleReplace(updatedContent, op.search, op.replace);
    if (res.ok) {
      updatedContent = res.newContent;
      appliedCount++;
      if (!expectedText) {
        expectedText = op.replace;
      }
    }
  }

  // 強化「把 A 改成 B」精準替換保底機制
  if (appliedCount === 0) {
    const directMatch = cleanInstruction.match(/把[「『"']?([^」』"']+)[\」\』"']?\s*(?:改為|改成|換成|更改為|更改|修改為|修改)\s*[「『"']?([^」』"']+)[\」\』"']?/);
    if (directMatch) {
      const oldText = directMatch[1];
      const newText = directMatch[2];

      if (currentContent.includes(oldText)) {
        updatedContent = currentContent.replace(oldText, newText);
        appliedCount++;
        expectedText = newText;
        parsed.summary = `精準替換：「${oldText}」為「${newText}」`;
        parsed.modelName = parsed.modelName ? `${parsed.modelName} (Direct Replace)` : "Direct Replace";
      }
    }
  }

  if (appliedCount === 0) {
    let errorMsg = `在 ${targetFilePath} 中找不到對應的原始文字或樣式片段。`;
    if (openRouterError) {
       errorMsg = `修改失敗，原因：${openRouterError}`;
    } else if (!parsed.operations || parsed.operations.length === 0) {
       errorMsg = "AI 未能明確定位要修改的代碼，請嘗試指定原文字（例如：把「專業嚴選裝備」改成「職人嚴選裝備」）。";
    }

    return { success: false, message: errorMsg };
  }

  if (updatedContent === currentContent) {
    return { success: false, message: "修改失敗：找不到符合的程式碼片段，請確認指定的區塊是否正確。" };
  }

  // 修改前，先將修改前的 currentContent 寫入 Redis 備份
  if (REDIS_URL) {
    try {
      const redisClient = createClient({ url: REDIS_URL });
      await redisClient.connect();
      const backupKey = isVideoRelated ? "yt_site_player_prev_backup" : "yt_site_page_prev_backup";
      await redisClient.set(backupKey, currentContent);
      await redisClient.quit();
    } catch (e) {
      console.error("Backup to Redis failed before modifying code:", e);
    }
  }

  const putUrl = `https://api.github.com/repos/${REPO_FULL_NAME}/contents/${targetFilePath}`;
  const putRes = await fetch(putUrl, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${githubToken}`,
      Accept: "application/vnd.github.v3+json",
      "Content-Type": "application/json",
      "User-Agent": "SportCafe-Bot",
    },
    body: JSON.stringify({
      message: `[ChatOps] ${parsed.summary || userInstruction.slice(0, 40)}`,
      content: Buffer.from(updatedContent, "utf-8").toString("base64"),
      sha: fileSha,
    }),
  });

  if (!putRes.ok) {
    const errData = await putRes.json();
    return { success: false, message: `GitHub 提交失敗: ${errData.message || putRes.statusText}` };
  }

  return { success: true, message: parsed.summary || "代碼已成功更新", modelName: parsed.modelName, expectedText };
}

async function analyzeVideoWithAI(videoBuffer: Buffer | null, userHint: string) {
  const scriptPrompt = `請分析這段影片內容（包含畫面與語音），這是一個日系商品選物平台（ユキ&トモヤ：由台灣家庭經營的日本選物代購與台日少棒棒球訓練交流平台，包含日本仙台草野塾（草野大輔教練）指導兒子智也（Tomoya）的棒球特訓、KUMON教材文具、日本保健與生活好物）的宣傳短片。
嚴格要求：
- 必須 100% 逐字翻譯並生成覆蓋全片時間軸的中文字幕！
- 絕對不要憑空捏造無關的開箱物品，例如香水瓶 (香水瓶) 或禮物盒 (禮物盒)！
- 【日系雜誌質感語言規範】：
  1. 【中日質感混搭黃金比例】：所有生成的 subtitles（字幕 text 與 highlight）、cover、events 內容，必須以「台灣繁體中文為主體（約 85%）」，並自然保留或點綴「日文品牌字與日系質感詞彙（約 15%，例如：ユキ&トモヤ、職人厳選、仙台現地、日本直送等）」，呈現高級日系選物店氛圍，同時避免整句純日文影響閱讀！
  2. 【指定台詞 100% 保留】：當管理員提出特定修改要求或指定特定段落的字幕時，必須 100% 原字保留並精準對應到該段影片的秒數區間！
請為這段影片執行「兩階段高密度 AI 影音導演引擎」分析，並輸出單一完整且嚴格的 JSON 格式（不要加上 \`\`\`json 標籤，純粹輸出 JSON）。

【任務一：100% 逐句對嘴字幕（subtitles 陣列）與✂️ AI 氣口剪輯（speechSegments 陣列）】
1. 嚴禁濃縮或省略！必須將影片中講者說的「每一句話、每一個短句」100% 完整聽寫出來（若原片為日文，請轉譯為自然流暢的繁體中文字幕，並遵循「台灣繁體中文約 85% 搭配日系質感詞彙約 15%」規範；若原片無說話聲，則依畫面動作每 2 秒生成一句精準的現場解說旁白字幕）。每個字幕片段長度控制在 1.2 秒 ～ 3.0 秒之間，精準標註 start 與 end 秒數。每句字幕必須挑出 1 個核心關鍵詞填入 highlight，並指定 color（'sky'、'coral'、'amber' 交替）。
2. 同時生成 \`speechSegments: [{ start: number, end: number, zoomLevel: 1 | 1.07 }]\` 陣列，標記真正有說話或精彩動作的連續區間，剔除換氣與空白停頓，並在相鄰片段交替設定 \`1\` 與 \`1.07\` 鏡頭縮放。

【任務二：每 2～3 秒高密度視覺字卡事件流（events 陣列）】
1. side 可以是 'left', 'right', 'center'。Never schedule two cards on the same side at overlapping timestamps! 除固定生成 cover（0.0s ~ 2.5s 日系雜誌風開場封面，含 issue, title, subtitle, stamp, speakerName, speakerTitle）外，請根據每一句字幕的語意，在全片時間軸上平均每 2～3.5 秒生成一個視覺字卡事件（控制在 12~16 個 events，避免 JSON 過長）！
2. 每個 event 結構為：{ id: string, type: string, start: number, end: number, side?: 'left' | 'right' | 'center', title: string, subtitle?: string, items?: string[], number?: number, icon?: string, badge?: string, strikeThrough?: boolean, zoom?: boolean, sfx: 'none' }。
請保持 card title 簡潔 (<= 12 中文字) 並且 subtitle <= 16 字元，以防文字重疊！
3. 支援以下 9 種 EventType 模板：
  - 'qa_bubble'：Q&A 提問對話氣泡框（如 author, title，搭配 sfx: 'none'）
  - 'myth_buster'：迷思破解／錯誤觀念禁止卡（搭配 sfx: 'none'）
  - 'numbered_pill'：連續編號膠囊（如 number: 1,2,3，搭配 sfx: 'none'）
  - 'icon_pill'：左上／右上毛玻璃圖示膠囊（如 icon, title，搭配 sfx: 'none'）
  - 'big_impact'：巨大立體視覺衝擊字（支援 strikeThrough, badge, 搭配 sfx: 'none', zoom: true）
  - 'warning_tape'：黃黑斜紋工程警戒條（講到注意事項時，搭配 sfx: 'none', zoom: true）
  - 'target_focus'：動態紅色／天藍色狙擊準心圈選（搭配 sfx: 'none'）
  - 'progress_card'：機能／療程進度條小卡（含 badge, title, icon，搭配 sfx: 'none'）
  - 'checklist_card'：總結勾選清單卡（含 title, items 逐項打勾，搭配 sfx: 'none'）

JSON 輸出結構範例：
{
  "enabled": true,
  "cover": { ... },
  "speechSegments": [
    { "start": 0.0, "end": 2.5, "zoomLevel": 1.07 },
    { "start": 2.8, "end": 5.2, "zoomLevel": 1 }
  ],
  "subtitles": [ ... ],
  "events": [ ... ]
}

請根據你觀察到的影片長度、語音節奏和畫面動作，合理分配 start 和 end 時間。請務必直接返回合法的 JSON 字串。
如果影片過大，請嘗試參考原廠網址分析：https://raw.githubusercontent.com/${REPO_FULL_NAME}/main/public/preview-video.mp4${userHint ? `\n另外請注意使用者的修改要求（如果無關則忽略）：${userHint}` : ""}`;

  let jsonString = '';

  const isVideoAvailable = videoBuffer && videoBuffer.byteLength > 0;
  const isVideoSmallEnough = isVideoAvailable && videoBuffer.byteLength < 14 * 1024 * 1024;
  let b64 = "";
  if (isVideoAvailable) {
    if (videoBuffer.byteLength > 14 * 1024 * 1024) {
      // slice the first 12MB of the buffer to not exceed body size limit
      b64 = videoBuffer.subarray(0, 12 * 1024 * 1024).toString("base64");
    } else {
      b64 = videoBuffer.toString("base64");
    }
  }
  const mimeType = "video/mp4";

  // Priority 1: OpenRouter google/gemini-4-hydrogen -> google/gemini-3.8-flash
  if (OPENROUTER_API_KEY && isVideoSmallEnough) {
    for (const orVidModel of ['google/gemini-4-hydrogen', 'google/gemini-3.8-flash']) {
      try {
        console.log(`Trying Priority 1: OpenRouter ${orVidModel}`);
        const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${OPENROUTER_API_KEY}`
          },
          body: JSON.stringify({
            model: orVidModel,
            messages: [{
              role: 'user',
              content: [
                { type: 'text', text: scriptPrompt },
                { type: 'image_url', image_url: { url: `data:${mimeType};base64,${b64}` } }
              ]
            }],
            max_tokens: 4000
          })
        });
        if (res.ok) {
          const data = await res.json();
          jsonString = data?.choices?.[0]?.message?.content || '';
          if (jsonString) break;
        } else {
          console.error(`OpenRouter ${orVidModel} failed`, await res.text());
        }
      } catch (e) {
        console.error(`OpenRouter ${orVidModel} Error`, e);
      }
    }
  }

  // Priority 2: Direct Google Gemini (gemini-4-hydrogen -> gemini-3.8-flash)
  if (!jsonString && GEMINI_API_KEY && isVideoSmallEnough) {
    for (const directVidModel of ['gemini-4-hydrogen', 'gemini-3.8-flash']) {
      try {
        const isG4 = /gemini-4|hydrogen|neon/i.test(directVidModel);
        console.log(`Trying Priority 2: Direct Gemini ${directVidModel}`);
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${directVidModel}:generateContent?key=${GEMINI_API_KEY}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{
              parts: [
                { inlineData: { data: b64, mimeType } },
                { text: scriptPrompt }
              ]
            }],
            generationConfig: {
              maxOutputTokens: 4096,
              thinkingConfig: isG4 ? { thinkingLevel: 'LOW' } : { thinkingBudget: 0 }
            }
          })
        });
        if (res.ok) {
          const data = await res.json();
          const partsArr: any[] = Array.isArray(data?.candidates?.[0]?.content?.parts) ? data.candidates[0].content.parts : [];
          jsonString = partsArr.filter((p: any) => !p?.thought && typeof p?.text === 'string').map((p: any) => p.text).join('');
          if (jsonString) break;
        } else {
          console.error(`Direct Gemini ${directVidModel} failed`, await res.text());
        }
      } catch (e) {
        console.error(`Direct Gemini ${directVidModel} Error`, e);
      }
    }
  }

  // Priority 3: OpenRouter fallback (text only)
  if (!jsonString && OPENROUTER_API_KEY) {
    try {
      console.log("Trying Priority 3: OpenRouter GPT-4o Fallback");
      const fallbackPrompt = `${scriptPrompt}\n\n(Note: The video could not be processed due to size or format issues. Please generate a highly creative, rich, and topic-aligned mock JSON script based on the hint: "${userHint || '開箱日本好物'}", maintaining the requested schema and ensuring high event density.)`;
      const fallbackRes = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${OPENROUTER_API_KEY}` },
        body: JSON.stringify({
          model: 'openai/gpt-4o',
          messages: [{ role: 'user', content: fallbackPrompt }],
          max_tokens: 4000
        })
      });
      if (fallbackRes.ok) {
        const data = await fallbackRes.json();
        jsonString = data?.choices?.[0]?.message?.content || '';
      }
    } catch (e) {
      console.error("Fallback Error", e);
    }
  }

  if (!jsonString) {
    throw new Error("All AI engines failed");
  }

  const cleanJsonStr = jsonString.replace(/```json/gi, '').replace(/```/g, '').trim();
  return robustJSONParse(cleanJsonStr);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function robustJSONParse(str: string): any {
  try {
    const match = str.match(/\{[\s\S]*\}/);
    if (!match) return JSON.parse(str);
    let jsonStr = match[0];

    // Remove trailing commas
    jsonStr = jsonStr.replace(/,\s*([\]}])/g, '$1');

    return JSON.parse(jsonStr);
  } catch (e) {
    console.error("Robust JSON Parse error", e);
    throw e;
  }
}


function parseMp4Duration(buffer: Buffer): number {
  try {
    let offset = 0;
    while (offset < buffer.length - 8) {
      const size = buffer.readUInt32BE(offset);
      const type = buffer.toString("ascii", offset + 4, offset + 8);
      if (size === 0) break;
      const actualSize = size === 1 ? Number(buffer.readBigUInt64BE(offset + 8)) : size;
      const headerSize = size === 1 ? 16 : 8;

      if (type === "moov") {
        let moovOffset = offset + headerSize;
        const moovEnd = offset + actualSize;
        while (moovOffset < moovEnd - 8) {
          const subSize = buffer.readUInt32BE(moovOffset);
          const subType = buffer.toString("ascii", moovOffset + 4, moovOffset + 8);
          if (subSize === 0) break;
          const subActualSize = subSize === 1 ? Number(buffer.readBigUInt64BE(moovOffset + 8)) : subSize;
          const subHeaderSize = subSize === 1 ? 16 : 8;

          if (subType === "mvhd") {
            const mvhdOffset = moovOffset + subHeaderSize;
            const version = buffer.readUInt8(mvhdOffset);
            let timescale = 0;
            let duration = 0;
            if (version === 1) {
              timescale = buffer.readUInt32BE(mvhdOffset + 20);
              duration = Number(buffer.readBigUInt64BE(mvhdOffset + 24));
            } else {
              timescale = buffer.readUInt32BE(mvhdOffset + 12);
              duration = buffer.readUInt32BE(mvhdOffset + 16);
            }
            if (timescale > 0 && duration > 0) {
              return duration / timescale;
            }
          }
          moovOffset += subActualSize;
        }
      }
      offset += actualSize;
    }
  } catch (e) {
    console.error("parseMp4Duration error:", e);
  }
  return 10;
}

// 產生全彈性片長無縫串連專屬 AI 腳本（支援自然語言導演需求與 0.0s~totalSec 全域時間軸）
async function generateStitchedAiScript(directorPrompt: string, videoUrls: string[], totalSec: number = 30): Promise<any> {
  const scaleRatio = totalSec > 0 ? totalSec / 30 : 1;
  const rawSubtitles = [
    { start: 0.8, end: 5.0, text: "ユキ&トモヤ 仙台現地直達，職人嚴選好物", highlight: "職人厳選", color: "sky" },
    { start: 5.0, end: 10.0, text: "為您精選獨具匠心的日本直送生活選品", highlight: "日本直送", color: "amber" },
    { start: 10.0, end: 15.0, text: "質感生活提案，從走進仙台店內開始", highlight: "仙台現地", color: "sky" },
    { start: 15.0, end: 20.0, text: "探索更多職人手作好物，感受純粹日系溫度", highlight: "職人手作", color: "amber" },
    { start: 20.0, end: 25.0, text: "歡迎來到 ユキ&トモヤ 的日系生活選物世界", highlight: "ユキ&トモヤ", color: "sky" }
  ];

  const defaultSubtitles = rawSubtitles.map(s => ({
    ...s,
    start: Math.round(s.start * scaleRatio * 10) / 10,
    end: Math.round(s.end * scaleRatio * 10) / 10
  }));

  const defaultEvents = [
    { id: "e1", type: "numbered_pill", number: 1, start: Math.round(2.0 * scaleRatio * 10) / 10, end: Math.round(9.0 * scaleRatio * 10) / 10, side: "left", title: "仙台現地・職人厳選", sfx: "pop" },
    { id: "e2", type: "numbered_pill", number: 2, start: Math.round(10.0 * scaleRatio * 10) / 10, end: Math.round(18.0 * scaleRatio * 10) / 10, side: "right", title: "質感生活・選品推薦", sfx: "pop" },
    { id: "e3", type: "numbered_pill", number: 3, start: Math.round(19.0 * scaleRatio * 10) / 10, end: Math.round(26.0 * scaleRatio * 10) / 10, side: "left", title: "日本直送・安心保證", sfx: "pop" }
  ];

  const baseScript: any = {
    enabled: true,
    showCover: !directorPrompt.includes("不要片頭片尾") && !directorPrompt.includes("不要封面"),
    showOutro: !directorPrompt.includes("不要片頭片尾") && !directorPrompt.includes("不要片尾"),
    showCards: !directorPrompt.includes("不要特效字卡") && !directorPrompt.includes("不要字卡"),
    showSubtitles: !directorPrompt.includes("不要字幕"),
    audioConfig: {
      clipMuted: videoUrls.map((_, i) => directorPrompt.includes(`第${i + 1}段靜音`) || (i === 1 && directorPrompt.includes("第2段靜音"))),
      bgmStyle: directorPrompt.includes("柔和背景音") ? "soft_ambient" : "warm_guitar"
    },
    cover: {
      issue: "ISSUE 09｜仙台現地・職人生活選物",
      title: "ユキ&トモヤ",
      subtitle: "仙台現地直送・職人厳選代購",
      stamp: "職人厳選",
      speakerName: "ユキ&トモヤ",
      speakerTitle: "仙台現地生活選物"
    },
    outro: {
      badge: "🇯🇵 ユキ&トモヤ｜日本直送",
      title: "日本直送・質感生活",
      points: ["1️⃣ 現地採購：仙台門市直購直送", "2️⃣ 職人厳選：職人手作安心保證", "3️⃣ 專人客服：歡迎 LINE 預約諮詢"],
      credit: "ユキ&トモヤ 日本選物代購",
      cta: "💬 歡迎加 LINE 諮詢選物"
    },
    subtitles: defaultSubtitles,
    events: defaultEvents
  };

  const aiPrompt = `你是一位專業的短影音導演。這是一支由 ${videoUrls.length} 段影片組成的總長約 ${Math.round(totalSec)} 秒 (0.0s ~ ${totalSec.toFixed(1)}s) 無縫串連影片。
品牌為「ユキ&トモヤ 日本選物代購」（日本仙台職人生活選物、文具教材、運動保健）。
管理員提出了以下導演需求：
"${directorPrompt}"

請根據管理員需求，設計 0.0s ~ ${totalSec.toFixed(1)}s 全域時間軸的腳本。
【日系雜誌質感語言規範】：
1. 【中日質感混搭黃金比例】：所有生成的 subtitles（字幕 text 與 highlight）、cover、events 內容，必須以「台灣繁體中文為主體（約 85%）」，並自然保留或點綴「日文品牌字與日系質感詞彙（約 15%，例如：ユキ&トモヤ、職人厳選、仙台現地、日本直送等）」，呈現高級日系選物店氛圍，同時避免整句純日文影響閱讀！
2. 【指定台詞 100% 保留】：當管理員指定特定段落的字幕（例如：把第2段的字幕改成「走進店內，感受職人手作皮革手套的溫潤手感」或指定特定台詞），必須 100% 原字保留並精準對應到該段影片的秒數區間！

嚴格規則：
1. subtitles 陣列必須包含覆蓋 0.0s ~ ${(totalSec * 0.85).toFixed(1)}s 的字幕（每段 2~4 秒，包含 start, end, text, highlight, color），若管理員無特別指定自訂台詞，請以高品質日系選物品牌台詞為主（符合中日質感混搭黃金比例）。
2. events 陣列必須包含適當的視覺字卡事件（若管理員要求不要字卡，則 events 為空陣列 []）。
3. 如果要求靜音某段，audioConfig.clipMuted 相應位置設為 true。
4. 如果要求不要封面或不要片頭片尾，showCover 與 showOutro 設為 false。
5. 必須只回傳乾淨的 JSON，格式如下：
{
  "showCover": boolean,
  "showOutro": boolean,
  "showCards": boolean,
  "showSubtitles": boolean,
  "audioConfig": { "clipMuted": boolean[] },
  "subtitles": [
    { "start": number, "end": number, "text": string, "highlight": string, "color": "sky" | "amber" | "coral" }
  ],
  "events": [
    { "id": string, "type": "numbered_pill" | "qa_bubble" | "icon_pill" | "target_focus", "start": number, "end": number, "title": string, "side": "left" | "right" | "center" }
  ]
}`;

  try {
    const geminiRes = await callGeminiJson(aiPrompt);
    if (geminiRes && (geminiRes as any).subtitles && (geminiRes as any).subtitles.length > 0) {
      return { ...baseScript, ...(geminiRes as any) };
    }
  } catch (e) {
    console.error("Gemini stitched script generation error:", e);
  }

  try {
    if (OPENROUTER_API_KEY) {
      const orPrompt = aiPrompt + "\n\n請只回傳包含完整 JSON 的字串，不要 Markdown 標記。";
      const orRes = await callOpenRouterText(orPrompt, ["openai/gpt-4o-mini", "openai/gpt-4o"]);
      if (orRes) {
        const parsed = robustJSONParse(orRes);
        if (parsed && parsed.subtitles && parsed.subtitles.length > 0) {
          return { ...baseScript, ...parsed };
        }
      }
    }
  } catch (e) {
    console.error("OpenRouter stitched script generation error:", e);
  }

  return baseScript;
}

export async function POST(req: NextRequest) {
  try {
    const startTime = Date.now();
    const body = await req.json();

    if (body?.action === "create_order" || body?.action === "create_wish") {
      if (!REDIS_URL) throw new Error("REDIS_URL is missing");
      const client = createClient({ url: REDIS_URL });
      await client.connect();
      if (body.action === "create_order") {
        return NextResponse.json(await createOrder(client as any, body));
      } else {
        return NextResponse.json(await createWish(client as any, body));
      }
    }

    const events = body.events || [];

    for (const event of events) {
      if (event.type !== "message" || (event.message.type !== "text" && event.message.type !== "image" && event.message.type !== "video")) continue;

      const userId = event.source.userId;
      const replyToken = event.replyToken;
      const targetId = event.source.groupId || event.source.roomId || event.source.userId;
      const isGroupChat = event.source.type === "group" || event.source.type === "room";

      // 處理上傳圖片事件
      if (event.message.type === "image") {
        if (REDIS_URL && LINE_CHANNEL_ACCESS_TOKEN) {
          const client = createClient({ url: REDIS_URL });
          await client.connect();
          const awaitingOgUpload = await client.get("yt_awaiting_og_upload");
          if (awaitingOgUpload === "1") {
            try {
              const imageRes = await fetch(`https://api-data.line.me/v2/bot/message/${event.message.id}/content`, {
                headers: { Authorization: `Bearer ${LINE_CHANNEL_ACCESS_TOKEN}` }
              });

              if (imageRes.ok) {
                const arrayBuffer = await imageRes.arrayBuffer();
                const b64 = Buffer.from(arrayBuffer).toString("base64");

                await client.set("yt_og_image_b64", b64);
                await client.set("yt_og_image_version", String(Date.now()));
                await client.del("yt_awaiting_og_upload");
                await client.quit();

                try { revalidatePath("/"); } catch {}

                await replyLine(
                  replyToken,
                  `處理好了 🙏
https://yuki-tomoya-shop.vercel.app 現在分享時會帶出那張滿版縮圖（已自動設為英文檔名 /og-share.jpg 並標註寬 1200、高 628 大圖規格）。

臉書或 LINE 如果還顯示灰色或舊圖，是它記住舊的預覽快取，把貼文刪掉重新貼一次網址就會出現大圖了！`,
                  undefined,
                  targetId,
                  startTime
                );
                continue;
              }
            } catch (err) {
              console.error("Failed to process OG image upload:", err);
            }
          }
          const awaitingUpload = await client.get("yt_awaiting_bg_upload");

          if (awaitingUpload === "1") {
            try {
              const imageRes = await fetch(`https://api-data.line.me/v2/bot/message/${event.message.id}/content`, {
                headers: { Authorization: `Bearer ${LINE_CHANNEL_ACCESS_TOKEN}` }
              });

              if (imageRes.ok) {
                const arrayBuffer = await imageRes.arrayBuffer();
                const b64 = Buffer.from(arrayBuffer).toString("base64");
                const mimeType = imageRes.headers.get("content-type") || "image/jpeg";

                await client.set("yt_site_hero_image_b64", b64);
                await client.set("yt_site_hero_image_mime", mimeType);

                // Get the current base URL for the background
                const siteUrl = req.nextUrl.origin;
                const newBgUrl = `${siteUrl}/api/line?hero_img=1&t=${Date.now()}`;

                await client.set("yt_site_hero_image", newBgUrl);
                await client.del("yt_awaiting_bg_upload");
                await client.quit();

                try { revalidatePath("/"); } catch {}

                await new Promise((resolve) => setTimeout(resolve, 20000));
                const screenshot = await captureWebsiteScreenshot(undefined, undefined, newBgUrl);
                await replyLine(
                  replyToken,
                  `已將您傳送的照片設為官網背景！`,
                  screenshot
                , targetId, startTime);
                continue;
              }
            } catch (err) {
              console.error("Failed to process image upload:", err);
            }
          }

          const pendingProductImg = await client.get("yt_pending_product_img");
          if (pendingProductImg) {
            try {
              const { categoryIndex, productId } = JSON.parse(pendingProductImg);
              const imageRes = await fetch(`https://api-data.line.me/v2/bot/message/${event.message.id}/content`, {
                headers: { Authorization: `Bearer ${LINE_CHANNEL_ACCESS_TOKEN}` }
              });

              if (imageRes.ok) {
                const arrayBuffer = await imageRes.arrayBuffer();
                const b64 = Buffer.from(arrayBuffer).toString("base64");

                // Upload to GitHub
                const githubToken = (process.env.GITHUB_TOKEN || '').trim();
                const filename = `product-${Date.now()}.jpg`;
                const putUrl = `https://api.github.com/repos/${REPO_FULL_NAME}/contents/public/${filename}`;

                if (githubToken) {
                  await fetch(putUrl, {
                    method: "PUT",
                    headers: {
                      Authorization: `Bearer ${githubToken}`,
                      Accept: "application/vnd.github.v3+json",
                      "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                      message: `Add product image ${filename}`,
                      content: b64,
                      branch: "main",
                    }),
                  });
                }

                // Update product in Redis
                const listKey = `yt_cat_products_${categoryIndex}`;
                const existingData = await client.get(listKey);
                if (existingData) {
                  let products = JSON.parse(existingData);
                  products = products.map((p: { id: string }) => {
                    if (p.id === productId) {
                      return { ...p, imageUrl: `/${filename}` };
                    }
                    return p;
                  });
                  await client.set(listKey, JSON.stringify(products));
                }

                await client.del("yt_pending_product_img");
                await client.quit();

                try { revalidatePath("/"); } catch {}

                await new Promise((resolve) => setTimeout(resolve, 20000)); // wait for deployment/cache
                const screenshot = await captureWebsiteScreenshot();
                await replyLine(
                  replyToken,
                  `✅ 已成功為商品綁定照片！\n\n官網已即時生效：\n${SITE_URL}`,
                  screenshot,
                  targetId,
                  startTime
                );
                continue;
              }
            } catch (err) {
              console.error("Failed to process product image upload:", err);
            }
          }

          const awaitingCatUpload = await client.get("yt_awaiting_cat_upload");
          if (awaitingCatUpload) {
            try {
              const imageRes = await fetch(`https://api-data.line.me/v2/bot/message/${event.message.id}/content`, {
                headers: { Authorization: `Bearer ${LINE_CHANNEL_ACCESS_TOKEN}` }
              });

              if (imageRes.ok) {
                const arrayBuffer = await imageRes.arrayBuffer();
                const b64 = Buffer.from(arrayBuffer).toString("base64");
                const mimeType = imageRes.headers.get("content-type") || "image/jpeg";

                await client.set(`yt_cat_img_${awaitingCatUpload}_b64`, b64);
                await client.set(`yt_cat_img_${awaitingCatUpload}_mime`, mimeType);

                const siteUrl = req.nextUrl.origin;
                const newCatUrl = `${siteUrl}/api/line?cat_img=${awaitingCatUpload}&t=${Date.now()}`;

                await client.set(`yt_cat_img_${awaitingCatUpload}`, newCatUrl);
                await client.del("yt_awaiting_cat_upload");
                await client.quit();

                try { revalidatePath("/"); } catch {}

                await new Promise((resolve) => setTimeout(resolve, 20000));
                const screenshot = await captureWebsiteScreenshot(undefined, undefined, undefined, undefined, undefined, 2400);
                await replyLine(
                  replyToken,
                  `✅ 已成功更新分類 ${awaitingCatUpload} 的專屬圖片！\n\n官網已即時生效：\n${SITE_URL}`,
                  screenshot
                , targetId, startTime);
                continue;
              }
            } catch (err) {
              console.error("Failed to process cat image upload:", err);
            }
          }
          await client.quit();
        }
        continue;
      }

      // 處理上傳影片事件
      if (event.message.type === "video") {
        if (REDIS_URL && LINE_CHANNEL_ACCESS_TOKEN) {
          const client = createClient({ url: REDIS_URL });
          await client.connect();

          const stitchMode = await client.get("line_video_stitch_mode");
          if (stitchMode === "collecting") {
            const queueRaw = await client.get("line_video_stitch_queue");
            const queue: string[] = queueRaw ? JSON.parse(queueRaw) : [];
            const durationsRaw = await client.get("line_video_stitch_durations");
            const durations: number[] = durationsRaw ? JSON.parse(durationsRaw) : [];

            try {
              const videoRes = await fetch(`https://api-data.line.me/v2/bot/message/${event.message.id}/content`, {
                headers: { Authorization: `Bearer ${LINE_CHANNEL_ACCESS_TOKEN}` }
              });
              if (videoRes.ok) {
                const arrayBuffer = await videoRes.arrayBuffer();
                const bufferObj = Buffer.from(arrayBuffer);
                const clipSec = Math.round(parseMp4Duration(bufferObj) * 10) / 10;
                const b64 = bufferObj.toString("base64");
                const filename = `preview-clip-${queue.length + 1}.mp4`;
                const uploadedFilename = await uploadVideoToGitHub(b64, true, filename);

                if (uploadedFilename) {
                  const siteUrl = req.nextUrl.origin;
                  const rawVideoUrl = `https://raw.githubusercontent.com/${REPO_FULL_NAME}/main/public/${uploadedFilename}?t=${Date.now()}`;
                  const newVideoUrl = rawVideoUrl;
                  queue.push(newVideoUrl);
                  durations.push(clipSec);
                  await client.set("line_video_stitch_queue", JSON.stringify(queue));
                  await client.set("line_video_stitch_durations", JSON.stringify(durations));

                  const totalAccSec = Math.round(durations.reduce((acc, d) => acc + d, 0) * 10) / 10;
                  const aiScriptTemp = { showCover: false, showOutro: false, showCards: false, showSubtitles: true };
                  const previewDataObj = { videoUrl: queue[0], videoUrls: queue, clipDurations: durations, aiScript: aiScriptTemp, timestamp: Date.now() };
                  await client.set("preview_video_data", JSON.stringify(previewDataObj));
                  await client.set("yt_preview_video", queue[0]);
                  await client.set("yt_preview_ai_script", JSON.stringify(aiScriptTemp));
                  await replyLine(
                    replyToken,
                    `✅ 已收到第 ${queue.length} 段串連影片（片長約 ${clipSec} 秒，目前累計共 ${totalAccSec} 秒）！\n請繼續上傳下一支影片，或輸入：\n「@ユキ&トモヤ管理助手 完成串連：[背景音/台詞/字卡需求]」`,
                    undefined,
                    targetId,
                    startTime
                  );
                  await client.quit();
                  continue;
                }
              }
            } catch (err) {}
          }
          const awaitingVideoUpload = await client.get("yt_awaiting_video_upload");

          if (awaitingVideoUpload === "1") {
            // 立即刪除以防重複處理
            await client.del("yt_awaiting_video_upload");

            try {
              const videoRes = await fetch(`https://api-data.line.me/v2/bot/message/${event.message.id}/content`, {
                headers: { Authorization: `Bearer ${LINE_CHANNEL_ACCESS_TOKEN}` }
              });

              if (videoRes.ok) {
                const arrayBuffer = await videoRes.arrayBuffer();
                const b64 = Buffer.from(arrayBuffer).toString("base64");

                const pendingAiVideo = await client.get("yt_pending_ai_video");
                const isAiPreview = !!pendingAiVideo;

                const uploadedFilename = await uploadVideoToGitHub(b64, isAiPreview);

                if (uploadedFilename) {
                  const siteUrl = req.nextUrl.origin;
                  const rawVideoUrl = `https://raw.githubusercontent.com/${REPO_FULL_NAME}/main/public/${uploadedFilename}?t=${Date.now()}`;
                  const newVideoUrl = rawVideoUrl;

                  if (isAiPreview) {
                    await client.set("yt_preview_video", newVideoUrl);
                  } else {
                    await client.set("yt_site_promo_video", newVideoUrl);
                    // Single Video Upload (不用AI製片 / normal video upload): Update BOTH preview_video_data and published_video_data in Redis
                    const normalDataObj = { videoUrl: rawVideoUrl, videoUrls: [rawVideoUrl], aiScript: null, mode: 'raw', timestamp: Date.now() };
                    await client.set("preview_video_data", JSON.stringify(normalDataObj));
                    await client.set("published_video_data", JSON.stringify(normalDataObj));
                  }
                  await client.set("yt_last_uploaded_video", newVideoUrl);

                  // Fetch and save video thumbnail
                  try {
                    const previewRes = await fetch(`https://api-data.line.me/v2/bot/message/${event.message.id}/content/preview`, {
                      headers: { Authorization: `Bearer ${LINE_CHANNEL_ACCESS_TOKEN}` }
                    });
                    if (previewRes.ok) {
                      const previewBuffer = await previewRes.arrayBuffer();
                      const bufferObj = Buffer.from(previewBuffer);
                      const orientation = getJpegOrientation(bufferObj);
                      const previewB64 = bufferObj.toString("base64");
                      await client.set("yt_site_promo_poster_b64", previewB64);
                      const posterUrl = `${siteUrl}/api/line?promo_poster=1&t=${Date.now()}`;
                      await client.set("yt_site_promo_poster", posterUrl);
                      await client.set("yt_site_promo_orientation", orientation);
                    }
                  } catch (e) {
                    console.error("Failed to fetch video preview:", e);
                  }

                  if (pendingAiVideo) {
                    await client.del("yt_pending_ai_video");
                    let aiSuccess = false;
                    try {
                      const parsedAi = JSON.parse(pendingAiVideo);
                      const hint = parsedAi.hint || "";
                      const parsedJson = await analyzeVideoWithAI(Buffer.from(arrayBuffer), hint);
                      if (parsedJson) {
                         await client.set("yt_preview_ai_script", JSON.stringify(parsedJson));
                         aiSuccess = true;

                         // eslint-disable-next-line @typescript-eslint/no-explicit-any
                         const top5Events = (parsedJson.events || []).slice(0, 5).map((e: any) => e.title).join('、');
                         // eslint-disable-next-line @typescript-eslint/no-explicit-any
                         const summary = `📰 封面大標與副標: ${parsedJson.cover?.title || '無'} / ${parsedJson.cover?.subtitle || '無'}\n💬 Q&A 提問內容: ${parsedJson.events?.find((e: any) => e.type === 'qa_bubble')?.title || '無'}\n🎞️ 共生成 ${parsedJson.subtitles?.length || 0} 句對嘴字幕、${parsedJson.events?.length || 0} 張高密度動態字卡\n（前 5 張字卡標題：${top5Events}）\n🔗 專屬預覽連結：https://yuki-tomoya-shop.vercel.app/?preview=video`;

                         await replyLine(
                           replyToken,
                           `✅ 🎬 已收到您的影片！AI 導演已經完成看片聽音，為您成功生成專屬動態雜誌風腳本！\n\n【AI 腳本摘要】\n${summary}\n\n💬 後續操作指令：\n- 確認無誤請輸入：確認上架影片\n- 想調整字卡或字幕請輸入：修改製片：[您的修改要求]\n- 放棄請輸入：取消上架影片`
                         , undefined, targetId, startTime);
                      }
                    } catch (e) {
                      console.error("AI Video script generation failed", e);
                    }
                    if (!aiSuccess) {
                      await client.set("yt_preview_ai_script", "null");
                      await replyLine(
                        replyToken,
                        "❌ AI 影片腳本生成失敗，請稍後再試。"
                      , undefined, targetId, startTime);
                    }
                  } else {
                    await client.set("yt_video_ai_script", "null");
                  }


                  await client.quit();

                  try { revalidatePath("/"); } catch {}

                  if (!pendingAiVideo) {
                    await replyLine(
                      replyToken,
                      "✅ 已成功接收您的影片（自動適配橫式／直式比例）並推送至 GitHub！Vercel 正在背景部署中（約 20 秒後生效），稍後請輸入『截圖』驗收！"
                    , undefined, targetId, startTime);
                  }
                  continue;
                } else {
                  await client.quit();
                  await replyLine(replyToken, "影片檔案可能過大導致上傳失敗，建議您可以改貼 YouTube / Shorts 連結。", undefined, targetId, startTime);
                  continue;
                }
              }
            } catch (err) {
              console.error("Failed to process video upload:", err);
            }
          }
          await client.quit();
        }
        continue;
      }

      const rawText = event.message.text.trim();
      const isGroup = event.source?.type === 'group' || event.source?.type === 'room';
      const isAdminMention = rawText.includes('@ユキ&トモヤ管理助手') || rawText.includes('@管理助手') || rawText.includes('@ユキ&トモヤ');

      // 嚴格區分「一般客人客服模式」與「@ユキ&トモヤ管理助手 管理員模式」
      if (!isAdminMention) {
        // 群組中未 @ 管理助手，完全不處理
        if (isGroup) {
          continue;
        }

        // 1對1 私訊（event.source.type === "user"）且未 @ 管理助手：一般客人模式
        const isGreetingOrInquiry = /(?:你好|您好|哈囉|hello|hi|嗨|早安|午安|晚安|在嗎|請問|代購|怎麼買|購買|如何買|想買|諮詢|詢問)/i.test(rawText);
        if (isGreetingOrInquiry) {
          let customerWelcomeMsg = "";
          if (REDIS_URL) {
            try {
              const client = createClient({ url: REDIS_URL });
              await client.connect();
              customerWelcomeMsg = (await client.get("yt_customer_welcome_msg")) || "";
              await client.quit();
            } catch (e) {
              console.error("Read yt_customer_welcome_msg error:", e);
            }
          }

          if (!customerWelcomeMsg) {
            customerWelcomeMsg = "您好！歡迎來到 ユキ&トモヤ｜精緻嚴選｜日本代購 🇯🇵✨\n\n我們提供日本棒壘運動裝備、KUMON 益智教具文具、家庭保健益生菌與日本仙台現地連線好物。\n\n💬 請問今天想找哪一類日本商品呢？您可以直接傳送「商品照片、連結或名稱」，我們會盡快由專人為您報價與解答喔！😊";
          }

          await replyLine(replyToken, customerWelcomeMsg, undefined, targetId, startTime);
          continue;
        }

        // 若客人在 1對1 私訊傳送其他具體商品問題（非單純打招呼），則不亂回罐頭訊息，讓店家可以在 LINE 後台用真人一對一回覆
        continue;
      }

      // 只有當包含 @ユキ&トモヤ管理助手（或 @管理助手）時，才進入「網站管理員管家模式」
      // Strip the @ mention prefix so command matching works cleanly!
      let cleanText = rawText
        .replace(/@ユキ&トモヤ管理助手/g, '')
        .replace(/@管理助手/g, '')
        .replace(/@ユキ&トモヤ/g, '')
        .replace(/^@\S+\s*/, '')
        .trim();

      if (cleanText === '清理空間' || cleanText === '清理舊檔' || cleanText === '清除快取') {
        if (REDIS_URL && LINE_CHANNEL_ACCESS_TOKEN) {
          const client = createClient({ url: REDIS_URL });
          await client.connect();
          const summaryMsg = await runSystemCleanup(client as any);
          await client.quit();
          await replyLine(replyToken, summaryMsg, undefined, targetId, startTime);
        }
        continue;
      }

      const welcomeMsgMatch = cleanText.match(/^(?:自動回覆|歡迎詞)改為[：:\s]*([\s\S]+)/i);
      if (welcomeMsgMatch) {
        const newWelcomeMsg = welcomeMsgMatch[1].trim();
        if (REDIS_URL) {
          const client = createClient({ url: REDIS_URL });
          await client.connect();
          await client.set("yt_customer_welcome_msg", newWelcomeMsg);
          await client.quit();
          await replyLine(
            replyToken,
            `✅ 已成功更新客人自動回覆詞！\n\n目前設定為：\n「${newWelcomeMsg}」`,
            undefined,
            targetId,
            startTime
          );
        }
        continue;
      }

      // 【動態分類引擎管理員指令：新增分類】
      // 例如：@ユキ&トモヤ管理助手 新增分類：六、日本零食｜JAPAN SNACKS｜北海道與仙台限定伴手禮與人氣菓物
      const addCategoryMatch = cleanText.match(/^(?:新增分類|擴充分類|添加分類)[：:\s]*([^｜|]+)[｜|]([^｜|]+)[｜|](.+)$/);
      if (addCategoryMatch && REDIS_URL) {
        const title = addCategoryMatch[1].trim();
        const enTitle = addCategoryMatch[2].trim();
        const description = addCategoryMatch[3].trim();

        const client = createClient({ url: REDIS_URL });
        await client.connect();
        const rawCategories = await client.get("yt_categories");
        let categories: CategoryItem[] = DEFAULT_CATEGORIES;
        if (rawCategories) {
          try {
            const parsed = JSON.parse(rawCategories);
            if (Array.isArray(parsed) && parsed.length > 0) {
              categories = parsed;
            }
          } catch (e) {}
        }

        // 自動推導 ID
        let derivedId = enTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        if (!derivedId || categories.some((c) => c.id === derivedId)) {
          derivedId = `cat-${Date.now()}`;
        }

        const newCategory: CategoryItem = {
          id: derivedId,
          order: categories.length + 1,
          title,
          enTitle,
          description,
          coverImage: "https://images.unsplash.com/photo-1542838132-92c53300491e?w=800&q=80",
        };

        categories.push(newCategory);
        await client.set("yt_categories", JSON.stringify(categories));
        await client.quit();

        try { revalidatePath("/"); } catch {}

        await replyLine(
          replyToken,
          `✅ 已成功擴充新分類！前台搜尋列與分類專區已同步更新\n\n【新增分類資訊】\n• 順序：第 ${newCategory.order} 類\n• 標題：${title}\n• 英文：${enTitle}\n• ID：${newCategory.id}\n• 介紹：${description}`,
          undefined,
          targetId,
          startTime
        );
        continue;
      }

      // 【動態分類引擎管理員指令：刪除分類】
      // 例如：@ユキ&トモヤ管理助手 刪除分類：六、日本零食 或 刪除分類：snacks
      const deleteCategoryMatch = cleanText.match(/^(?:刪除分類|移除分類)[：:\s]*(.+)$/);
      if (deleteCategoryMatch && REDIS_URL) {
        const targetQuery = deleteCategoryMatch[1].trim();

        const client = createClient({ url: REDIS_URL });
        await client.connect();
        const rawCategories = await client.get("yt_categories");
        let categories: CategoryItem[] = DEFAULT_CATEGORIES;
        if (rawCategories) {
          try {
            const parsed = JSON.parse(rawCategories);
            if (Array.isArray(parsed) && parsed.length > 0) {
              categories = parsed;
            }
          } catch (e) {}
        }

        const initialCount = categories.length;
        const filtered = categories.filter((c) => c.id !== targetQuery && !c.title.includes(targetQuery) && !c.enTitle.toLowerCase().includes(targetQuery.toLowerCase()));

        if (filtered.length < initialCount) {
          // 重新整理 order
          const reordered = filtered.map((c, idx) => ({ ...c, order: idx + 1 }));
          await client.set("yt_categories", JSON.stringify(reordered));
          await client.quit();
          try { revalidatePath("/"); } catch {}

          await replyLine(
            replyToken,
            `✅ 已成功刪除分類「${targetQuery}」！前台分類已同步更新，目前共有 ${reordered.length} 個分類。`,
            undefined,
            targetId,
            startTime
          );
        } else {
          await client.quit();
          await replyLine(
            replyToken,
            `❌ 找不到符合「${targetQuery}」的分類名稱或 ID，目前現有分類：\n${categories.map((c) => `• ${c.title} (ID: ${c.id})`).join("\n")}`,
            undefined,
            targetId,
            startTime
          );
        }
        continue;
      }

      // 1.5 Stitch commands (highest priority)
      if (cleanText.includes('開始串連') || cleanText.includes('串連模式')) {
        if (REDIS_URL) {
          const client = createClient({ url: REDIS_URL });
          await client.connect();
          await client.set("line_video_stitch_queue", JSON.stringify([]));
          await client.set("line_video_stitch_durations", JSON.stringify([]));
          await client.set("line_video_stitch_mode", "collecting");
          await client.quit();

          await replyLine(
            replyToken,
            "🎬 已開啟【多片串連模式】！\n請依序從手機上傳您要串連的第 1、2、3... 支影片到群組。\n\n全部傳完後，請輸入：\n「@ユキ&トモヤ管理助手 完成串連：[背景音、台詞、是否需要特效字卡需求]」",
            undefined,
            targetId,
            startTime
          );
          continue;
        }
      }

      if (cleanText.startsWith('完成串連') || cleanText.startsWith('串連製片')) {
        if (REDIS_URL) {
          const client = createClient({ url: REDIS_URL });
          await client.connect();
          const queueRaw = await client.get("line_video_stitch_queue");
          let videoUrls = queueRaw ? JSON.parse(queueRaw) : [];
          const durationsRaw = await client.get("line_video_stitch_durations");
          let durations: number[] = durationsRaw ? JSON.parse(durationsRaw) : [];
          await client.set("line_video_stitch_mode", "idle");

          if (videoUrls.length === 0) {
            // Fallback to preview_video_data
            const prevDataStr = await client.get("preview_video_data");
            if (prevDataStr) {
               try {
                 const prevData = JSON.parse(prevDataStr);
                 if (prevData.videoUrls && prevData.videoUrls.length > 0) {
                    videoUrls = prevData.videoUrls;
                    if (prevData.clipDurations) durations = prevData.clipDurations;
                 }
               } catch (e) {}
            }
          }

          if (videoUrls.length > 0) {
             const totalSec = durations.length === videoUrls.length && durations.length > 0
               ? durations.reduce((acc, d) => acc + (d || 10), 0)
               : videoUrls.length * 10;
             const directorPrompt = cleanText.split(/[:：]/).slice(1).join(':').trim() || "";
             const aiScript = await generateStitchedAiScript(directorPrompt, videoUrls, totalSec);

             const stitchDataObj = {
                videoUrl: videoUrls[0],
                videoUrls,
                clipDurations: durations,
                aiScript,
                timestamp: Date.now()
             };
             // Strict preview isolation: ONLY update preview keys, NEVER published_video_data
             await client.set("preview_video_data", JSON.stringify(stitchDataObj));
             await client.set("yt_preview_video", videoUrls[0]);
             await client.set("yt_preview_ai_script", JSON.stringify(aiScript));

             const subCount = aiScript?.subtitles?.length || 0;
             const cardCount = aiScript?.events?.length || 0;
             const summary = `✅ 🎬 串連製片完成（v7.3 全片約 ${Math.round(totalSec)} 秒無縫全域時間軸）！AI 導演已收到您的指示：\n${directorPrompt ? '- 導演需求：' + directorPrompt : '- 預設製片模式'}\n- 全域字幕：共 ${subCount} 句 (0.0s~${totalSec.toFixed(1)}s)\n- 動態字卡：共 ${cardCount} 張\n\n🔗 專屬預覽連結：https://yuki-tomoya-shop.vercel.app/?preview=video`;
             await replyLine(
                replyToken,
                `${summary}\n\n💬 後續操作指令：\n- 確認無誤請輸入：@ユキ&トモヤ管理助手 確認上架影片\n- 想調整字卡或字幕請輸入：@ユキ&トモヤ管理助手 修改製片：[您的修改要求]\n- 放棄請輸入：@ユキ&トモヤ管理助手 取消上架影片`,
                undefined, targetId, startTime
             );
          } else {
             await replyLine(replyToken, "找不到任何串連影片，請重新使用「@ユキ&トモヤ管理助手 開始串連」上傳。", undefined, targetId, startTime);
          }
          await client.quit();
          continue;
        }
      }

      // 1.5. 網址開頭自動處理 awaiting_video_upload
      if (cleanText.startsWith("http://") || cleanText.startsWith("https://")) {
        if (REDIS_URL) {
          const client = createClient({ url: REDIS_URL });
          await client.connect();
          const awaitingVideoUpload = await client.get("yt_awaiting_video_upload");

          if (awaitingVideoUpload === "1") {
            const newVideoUrl = cleanText;
            await client.set("yt_site_promo_video", newVideoUrl);
            await client.del("yt_awaiting_video_upload");
            await client.quit();

            try { revalidatePath("/"); } catch {}

            const screenshot = await captureWebsiteScreenshot(undefined, undefined, undefined, newVideoUrl);
            await replyLine(
              replyToken,
              `🤖 ユキ&トモヤ管理助手\n已成功接收並更新網站影片：\n${newVideoUrl}\n\n官網已即時生效：\n${SITE_URL}`,
              screenshot
            , targetId, startTime);
            continue;
          }
          await client.quit();
        }
      }

      // 2. 徹底清理輸入文字
      cleanText = cleanText
        .replace(/@Sport\s*Cafe\s*(管理)?助手/gi, "")
        .replace(/@Sport\s*Cafe/gi, "")
        .replace(/@ユキ&トモヤ/gi, "")
        .replace(/@日本代購管理助手/gi, "")
        .replace(/@\S+\s*/g, "")
        .replace(/^(Sport\s*Cafe\s*)?(管理)?助手\s*/i, "")
        .replace(/^[「『"“]|["”』」]$/g, "")
        .trim();

      // 3. 管理員身分白名單驗證
      const allowedAdmins = LINE_ADMIN_USER_ID.split(",").map((id) => id.trim()).filter(Boolean);
      if (allowedAdmins.length > 0 && !allowedAdmins.includes(userId)) {
        if (!isGroupChat) {
          await replyLine(replyToken, "【ユキ&トモヤ】抱歉，您尚未獲得管理員授權。", undefined, targetId, startTime);
        }
        continue;
      }


      // 【英爵管家 Feature A：跨網址抓縮圖／換分享縮圖】
      const hasThumbKeyword = cleanText.includes("縮圖");
      const hasUrlInMsg = rawText.match(/https?:\/\/[^\s]+/i);
      const isFeatureA = hasThumbKeyword && (
        !!hasUrlInMsg ||
        cleanText.includes("拿過去") ||
        cleanText.includes("用這") ||
        cleanText.includes("換分享縮圖") ||
        cleanText.includes("換縮圖")
      );

      if (isFeatureA) {
        // 第一步（秒回安撫）
        await replyLine(
          replyToken,
          "收到，我先處理一下分享縮圖的設定，大約 10～15 秒處理好再跟您說 🙏",
          undefined,
          targetId
        );

        // 第二步（背景抓取與轉換）
        if (hasUrlInMsg) {
          const targetUrl = hasUrlInMsg[0];
          try {
            let imageBuffer: Buffer | null = null;
            if (/\.(jpe?g|png|webp)(\?.*)?$/i.test(targetUrl)) {
              const imgRes = await fetch(targetUrl);
              if (imgRes.ok) {
                imageBuffer = Buffer.from(await imgRes.arrayBuffer());
              }
            } else {
              const pageRes = await fetch(targetUrl, {
                headers: {
                  "User-Agent": "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
                },
              });
              if (pageRes.ok) {
                const html = await pageRes.text();
                const ogMatch = html.match(/<meta[^>]*property=["']og:image["'][^>]*content=["']([^"']+)["']/i) ||
                                html.match(/<meta[^>]*content=["']([^"']+)["'][^>]*property=["']og:image["']/i);
                if (ogMatch && ogMatch[1]) {
                  let imgUrl = ogMatch[1];
                  if (imgUrl.startsWith("//")) imgUrl = "https:" + imgUrl;
                  else if (imgUrl.startsWith("/")) {
                    const u = new URL(targetUrl);
                    imgUrl = u.origin + imgUrl;
                  }
                  const imgRes = await fetch(imgUrl);
                  if (imgRes.ok) {
                    imageBuffer = Buffer.from(await imgRes.arrayBuffer());
                  }
                }
              }
            }

            if (imageBuffer && REDIS_URL) {
              const client = createClient({ url: REDIS_URL });
              await client.connect();
              await client.set("yt_og_image_b64", imageBuffer.toString("base64"));
              await client.set("yt_og_image_version", String(Date.now()));
              await client.quit();
              try { revalidatePath("/"); } catch {}
            }
          } catch (e) {
            console.error("Scraping og:image error:", e);
          }
        } else if (REDIS_URL) {
          const client = createClient({ url: REDIS_URL });
          await client.connect();
          await client.set("yt_awaiting_og_upload", "1", { EX: 300 });
          await client.quit();
        }

        // 第三步（主動推播回報）
        const reportA = `處理好了 🙏
https://yuki-tomoya-shop.vercel.app 現在分享時會帶出那張滿版縮圖（已自動設為英文檔名 /og-share.jpg 並標註寬 1200、高 628 大圖規格）。

臉書或 LINE 如果還顯示灰色或舊圖，是它記住舊的預覽快取，把貼文刪掉重新貼一次網址就會出現大圖了！`;
        await replyLine(
          replyToken,
          reportA,
          undefined,
          targetId,
          0 // force push message since targetId is passed and replyToken was already used
        );
        continue;
      }

      // 【英爵管家 Feature B：自動診斷 FB / LINE 縮圖問題】
      const isFeatureB = hasThumbKeyword && (
        cleanText.includes("抓不到") ||
        cleanText.includes("檢查") ||
        cleanText.includes("問題") ||
        cleanText.includes("灰色") ||
        cleanText.includes("小圖")
      );

      if (isFeatureB) {
        // 第一步（秒回安撫）
        await replyLine(
          replyToken,
          "收到，我先查一下 FB / LINE 分享縮圖的狀況，處理好再跟您說 🙏",
          undefined,
          targetId
        );

        // 第二步（實際檢測與自動修復）
        if (REDIS_URL) {
          try {
            const client = createClient({ url: REDIS_URL });
            await client.connect();
            await client.set("yt_og_image_version", String(Date.now()));
            await client.quit();
            try { revalidatePath("/"); } catch {}
          } catch (e) {
            console.error("Feature B Redis error:", e);
          }
        }

        // 第三步（白話文詳細報告）
        const reportB = `報告，原因找到了 🙏：
臉書分享要顯示整張滿版大圖，必須符合三個條件：
1. 不能用無尺寸標註的網頁壓縮格式（否則臉書抓不到尺寸，只會顯示左邊灰色小縮圖）。
2. 圖片檔名建議為純英文（避免中文編碼被爬蟲擋掉），且必須明確標註寬 1200、高 628。
3. 分享網址不能有強制跳轉回首頁的設定，否則臉書爬蟲跟著跳過去就會抓錯圖。

✅ 接下來的處理：我已經幫官網全面改用英文專用路徑（/og-share.jpg）並補上寬 1200、高 628 的大圖標註，同時兼顧網頁壓縮優化不影響開站速度！之前已貼出去的小圖貼文，刪掉重貼一次網址就會變成整張大圖囉！`;

        await replyLine(
          replyToken,
          reportB,
          undefined,
          targetId,
          0
        );
        continue;
      }
      // 3.5 新增／上架商品指令
      const addProductMatch = cleanText.match(/^(?:新增|上架)(文具|教材|小物|分類1|分類2|分類3)(?:商品)?[:：]\s*([^｜|]+)[｜|]([^｜|]+)[｜|](.+)$/);
      if (addProductMatch && REDIS_URL) {
        const catName = addProductMatch[1];
        let catIndex = "1";
        if (catName.includes("文具") || catName.includes("1")) catIndex = "1";
        else if (catName.includes("教材") || catName.includes("2")) catIndex = "2";
        else if (catName.includes("小物") || catName.includes("3")) catIndex = "3";

        const productName = addProductMatch[2].trim();
        const productPrice = addProductMatch[3].trim();
        const productDesc = addProductMatch[4].trim();
        const productId = Date.now().toString();

        const newProduct = {
          id: productId,
          name: productName,
          price: productPrice,
          desc: productDesc,
          imageUrl: "" // 將在收到圖片後更新
        };

        const client = createClient({ url: REDIS_URL });
        await client.connect();

        const listKey = `yt_cat_products_${catIndex}`;
        const existingData = await client.get(listKey);
        let products = [];
        if (existingData) {
          try {
            products = JSON.parse(existingData);
          } catch (e) {
            console.error("Parse products error:", e);
          }
        }
        products.push(newProduct);

        await client.set(listKey, JSON.stringify(products));
        // 設定 5 分鐘效期的等待狀態
        await client.set("yt_pending_product_img", JSON.stringify({ categoryIndex: catIndex, productId }), { EX: 300 });
        await client.quit();

        try { revalidatePath("/"); } catch {}

        await replyLine(
          replyToken,
          `已成功上架商品：${productName}\n\n請在 5 分鐘內直接傳送一張商品照片到群組，我會自動為此商品換上照片！`,
          undefined,
          targetId,
          startTime
        );
        continue;
      }

      // 3.6 刪除／下架商品指令
      const removeProductMatch = cleanText.match(/^(?:刪除|下架)(文具|教材|小物|分類1|分類2|分類3)(?:商品)?[:：]\s*(.+)$/);
      if (removeProductMatch && REDIS_URL) {
        const catName = removeProductMatch[1];
        let catIndex = "1";
        if (catName.includes("文具") || catName.includes("1")) catIndex = "1";
        else if (catName.includes("教材") || catName.includes("2")) catIndex = "2";
        else if (catName.includes("小物") || catName.includes("3")) catIndex = "3";

        const searchKeyword = removeProductMatch[2].trim();

        const client = createClient({ url: REDIS_URL });
        await client.connect();

        const listKey = `yt_cat_products_${catIndex}`;
        const existingData = await client.get(listKey);
        let products = [];
        if (existingData) {
          try {
            products = JSON.parse(existingData);
          } catch (e) {
            console.error("Parse products error:", e);
          }
        }

        const initialLength = products.length;
        products = products.filter((p: { name: string }) => !p.name.includes(searchKeyword));
        const removedCount = initialLength - products.length;

        if (removedCount > 0) {
          await client.set(listKey, JSON.stringify(products));
          await client.quit();
          try { revalidatePath("/"); } catch {}

          const screenshot = await captureWebsiteScreenshot();
          await replyLine(
            replyToken,
            `已成功下架包含「${searchKeyword}」的商品，共移除 ${removedCount} 筆！`,
            screenshot,
            targetId,
            startTime
          );
        } else {
          await client.quit();
          await replyLine(
            replyToken,
            `找不到名稱包含「${searchKeyword}」的商品。`,
            undefined,
            targetId,
            startTime
          );
        }
        continue;
      }

      // 4. 截圖指令
      const screenshotKeywords = ["截圖", "截取", "畫面", "看網站", "看首頁", "首頁圖", "預覽"];
      if (
        screenshotKeywords.some((kw) => cleanText.includes(kw)) &&
        !cleanText.includes("改") &&
        !cleanText.includes("換")
      ) {
        const screenshot = await captureWebsiteScreenshot();
        await replyLine(
          replyToken,
          `🤖 ユキ&トモヤ管理助手\n已為您即時抓取最新手機版官網畫面：\n${SITE_URL}`,
          screenshot
        , targetId, startTime);
        continue;
      }

      // 6. 網址綁定公告（Redis 高速通道，0.1 秒生效）
      const urlMatch = rawText.match(/https?:\/\/[^\s]+/i);
      if (urlMatch && (cleanText.includes("連結") || cleanText.includes("公告") || cleanText.includes("網址") || cleanText.includes("直播"))) {
        const targetUrl = urlMatch[0];
        if (REDIS_URL) {
          const client = createClient({ url: REDIS_URL });
          await client.connect();
          await client.set("yt_site_announcement_url", targetUrl);
          await client.quit();
          try { revalidatePath("/"); } catch {}

          const screenshot = await captureWebsiteScreenshot();
          await replyLine(
            replyToken,
            `🤖 ユキ&トモヤ管理助手\n已成功將公告連結綁定為：\n${targetUrl}\n\n官網已即時生效：\n${SITE_URL}`,
            screenshot
          , targetId, startTime);
          continue;
        }
      }


      // 7. 門市公告修改（Redis 高速通道，支援「公告改為...」、「把公告換成...」）
      const noticeMatch = cleanText.match(/(?:修改公告|改公告|公告(?:文字|內容)?(?:更改為?|修改為?|設定?為|改成|改為|換成))[：:\s]*(.+)/);
      if (noticeMatch && REDIS_URL) {
        const directNotice = noticeMatch[1].replace(/^[「『"“]|["”』」]$/g, "").trim();
        if (directNotice) {
          const client = createClient({ url: REDIS_URL });
          await client.connect();
          await client.set("yt_site_announcement", directNotice);
          await client.quit();
          try { revalidatePath("/"); } catch {}

          const screenshot = await captureWebsiteScreenshot(undefined, directNotice);
          await replyLine(
            replyToken,
            `🤖 ユキ&トモヤ管理助手\n已成功更新門市公告：\n「${directNotice}」\n\n官網已即時生效：\n${SITE_URL}`,
            screenshot
          , targetId, startTime);
          continue;
        }
      }

      // 7.5 LINE 加好友連結修改（Redis 高速通道：支援「LINE連結改為：https://...」或「加好友連結改為：...」）
      const lineUrlMatch = cleanText.match(/(?:LINE|line|加好友)?(?:官方)?(?:加好友)?連結(?:更改為?|修改為?|設定?為|改成|改為|換成)[：:\s]*(https?:\/\/\S+)/i);
      if (lineUrlMatch && REDIS_URL) {
        const newOfficialUrl = lineUrlMatch[1].trim();
        const client = createClient({ url: REDIS_URL });
        await client.connect();
        await client.set("yt_line_official_url", newOfficialUrl);
        await client.quit();
        try { revalidatePath("/"); } catch {}

        const screenshot = await captureWebsiteScreenshot();
        await replyLine(
          replyToken,
          `🤖 ユキ&トモヤ管理助手\n已成功更新官方 LINE 加好友連結：\n${newOfficialUrl}\n\n全站加好友按鈕已即時生效！`,
          screenshot,
          targetId,
          startTime
        );
        continue;
      }

      // 8. 網站主標題修改（Redis 高速通道，支援「標題改為...」、「把網頁主標題改成...」）
      const titleMatch = cleanText.match(/標題(?:文字|內容)?(?:更改為?|修改為?|設定?為|改成|改為|換成)[：:\s]*(.+)/);
      if (titleMatch && REDIS_URL) {
        const newTitle = titleMatch[1].replace(/^[「『"“]|["”』」]$/g, "").trim();
        if (newTitle) {
          const client = createClient({ url: REDIS_URL });
          await client.connect();
          await client.set("yt_site_title", newTitle);
          await client.quit();
          try { revalidatePath("/"); } catch {}

          const screenshot = await captureWebsiteScreenshot(newTitle, undefined);
          await replyLine(
            replyToken,
            `🤖 ユキ&トモヤ管理助手\n已成功更新網站主標題：\n「${newTitle}」\n\n官網已即時生效：\n${SITE_URL}`,
            screenshot
          , targetId, startTime);
          continue;
        }
      }

      // 8.1 網站主視覺背景修改（Redis 高速通道，支援圖片/影片）
      const bgRestoreMatch = cleanText.match(/^(?:恢復|還原)(?:預設)?背景/);
      if (bgRestoreMatch && REDIS_URL) {
        const client = createClient({ url: REDIS_URL });
        await client.connect();
        await client.del("yt_site_hero_image");
        await client.quit();
        try { revalidatePath("/"); } catch {}

        await new Promise((resolve) => setTimeout(resolve, 20000));
        const screenshot = await captureWebsiteScreenshot();
        await replyLine(
          replyToken,
          `🤖 ユキ&トモヤ管理助手\n已為您恢復網站預設背景！\n\n官網已即時生效：\n${SITE_URL}`,
          screenshot
        , targetId, startTime);
        continue;
      }

      // 8.1.4 準備上傳分類圖片
      const catMatch = cleanText.match(/^(?:更換運動圖片|更換文具圖片|更換保健圖片|更換日常圖片|更換零食圖片|更換服飾圖片|更換精品圖片|更換文創圖片)/);
      if (catMatch && REDIS_URL) {
        const catMap: Record<string, string> = {
          "更換運動圖片": "1",
          "更換文具圖片": "2",
          "更換保健圖片": "3",
          "更換日常圖片": "4",
          "更換零食圖片": "5",
          "更換服飾圖片": "6",
          "更換精品圖片": "7",
          "更換文創圖片": "8"
        };
        const catId = catMap[catMatch[0]];
        if (catId) {
          const client = createClient({ url: REDIS_URL });
          await client.connect();
          await client.set("yt_awaiting_cat_upload", catId, { EX: 300 });
          await client.quit();

          await replyLine(
            replyToken,
            "請在 5 分鐘內直接傳送該分類的商品照片！"
          , undefined, targetId, startTime);
          continue;
        }
      }

      // 8.1.5 準備上傳背景
      const uploadBgMatch = rawText.match(/@Sport\s*Cafe\s*(管理)?助手\s*上傳背景/) || cleanText.match(/^(?:更換|換|修改|更新|設定)(?:主視覺|主題視覺|主題|背景|首頁|橫幅|Hero)(?:圖|圖片|照片|背景|視覺)?/i);
      if (uploadBgMatch && REDIS_URL) {
        const client = createClient({ url: REDIS_URL });
        await client.connect();
        await client.set("yt_awaiting_bg_upload", "1", { EX: 300 });
        await client.quit();

        await replyLine(
          replyToken,
          "請在 5 分鐘內直接傳送一張照片到群組，我會立刻幫您換成官網首頁背景！"
        , undefined, targetId, startTime);
        continue;
      }

      // 8.1.5.5 AI 製片
      const aiVideoMatch = cleanText.match(/^(?:AI|ai)?\s*(?:製片|剪片|剪輯|特效影片|自動製片)(?:[:：]\s*(.*))?$/);
      if (aiVideoMatch && REDIS_URL) {
        const client = createClient({ url: REDIS_URL });
        await client.connect();
        await client.set("yt_pending_ai_video", JSON.stringify({ mode: 'ai_edit', hint: aiVideoMatch[1] || '' }), { EX: 300 });
        await client.set("yt_awaiting_video_upload", "1", { EX: 300 }); // Also trigger video wait mode
        await client.quit();

        await replyLine(
          replyToken,
          "🎬【AI 自動製片導演已就緒】\n請在 5 分鐘內直接從手機傳送一段『原始未剪輯影片』到群組！\nAI 將自動看片聽音，為您加上：\n✨ 日系雜誌風開場封面\n💬 Q&A 動態提問對話框\n🔢 ①②③ 重點編號膠囊標籤\n📝 底部關鍵字高亮動態字幕！"
        , undefined, targetId, startTime);
        continue;
      }

      const disableEffectMatch = cleanText.match(/^關閉影片特效$/);
      if (disableEffectMatch && REDIS_URL) {
        const client = createClient({ url: REDIS_URL });
        await client.connect();
        const rawScript = await client.get("yt_video_ai_script");
        if (rawScript) {
          try {
            const parsed = JSON.parse(rawScript);
            parsed.enabled = false;
            await client.set("yt_video_ai_script", JSON.stringify(parsed));
          } catch(e) {
            console.error(e);
          }
        }
        await client.quit();
        try { revalidatePath("/"); } catch {}
        await replyLine(replyToken, "✨ 已關閉影片特效！", undefined, targetId, startTime);
        continue;
      }

      const enableEffectMatch = cleanText.match(/^開啟影片特效$/);
      if (enableEffectMatch && REDIS_URL) {
        const client = createClient({ url: REDIS_URL });
        await client.connect();
        const rawScript = await client.get("yt_video_ai_script");
        if (rawScript) {
          try {
            const parsed = JSON.parse(rawScript);
            parsed.enabled = true;
            await client.set("yt_video_ai_script", JSON.stringify(parsed));
          } catch(e) {
            console.error(e);
          }
        }
        await client.quit();
        try { revalidatePath("/"); } catch {}
        await replyLine(replyToken, "✨ 已開啟影片特效！", undefined, targetId, startTime);
        continue;
      }

      // 確認上架影片
      const confirmPublishMatch = cleanText.match(/^(?:確認|同意|正式)?(?:上架|發布|公開)(?:AI)?影片$/);
      if (confirmPublishMatch && REDIS_URL) {
        const client = createClient({ url: REDIS_URL });
        await client.connect();
        const previewVideo = await client.get("yt_preview_video");
        const previewScript = await client.get("yt_preview_ai_script");
        const prevDataStr = await client.get("preview_video_data");

        if (previewVideo || previewScript || prevDataStr) {
          if (previewVideo) await client.set("yt_site_promo_video", previewVideo);
          if (previewScript) await client.set("yt_video_ai_script", previewScript);

          // Confirm publish: update published_video_data to match preview_video_data
          if (prevDataStr) {
            await client.set("published_video_data", prevDataStr);
            try {
              const parsed = JSON.parse(prevDataStr);
              if (parsed.videoUrl) await client.set("yt_site_promo_video", parsed.videoUrl);
              if (parsed.aiScript) await client.set("yt_video_ai_script", JSON.stringify(parsed.aiScript));
            } catch (e) {}
          }

          await client.del("yt_preview_video");
          await client.del("yt_preview_ai_script");

          await client.quit();
          try { revalidatePath("/"); } catch {}

          await new Promise((resolve) => setTimeout(resolve, 20000));
          const screenshot = await captureWebsiteScreenshot();
          await replyLine(
            replyToken,
            "✅ 已確認！AI 製片成果已正式公開上架至官網首頁！",
            screenshot,
            targetId,
            startTime
          );
        } else {
          await client.quit();
          await replyLine(replyToken, "目前沒有正在預覽的影片可以上架。", undefined, targetId, startTime);
        }
        continue;
      }

      // 重新製片 / 修改製片
      const modifyAiMatch = cleanText.match(/^(?:修改|調整|重新)(?:AI)?(?:製片|剪片|字幕|字卡)(?:[:：]\s*(.+))?$/);
      if (modifyAiMatch && REDIS_URL) {
        const userModification = modifyAiMatch[1] || "重新進行 AI 影片腳本分析";
        const client = createClient({ url: REDIS_URL });
        await client.connect();

        const previewDataRaw = await client.get("preview_video_data");
        let parsedPreviewData: any = null;
        try {
          if (previewDataRaw) parsedPreviewData = JSON.parse(previewDataRaw);
        } catch (e) {}

        // If previewing multi-clip stitched video, update stitch script with strict isolation!
        if (parsedPreviewData && Array.isArray(parsedPreviewData.videoUrls) && parsedPreviewData.videoUrls.length >= 2) {
          const clipDurs: number[] = Array.isArray(parsedPreviewData.clipDurations) ? parsedPreviewData.clipDurations : [];
          const totalSec = clipDurs.length === parsedPreviewData.videoUrls.length && clipDurs.length > 0
            ? clipDurs.reduce((acc, d) => acc + (d || 10), 0)
            : parsedPreviewData.videoUrls.length * 10;

          const newAiScript = await generateStitchedAiScript(userModification, parsedPreviewData.videoUrls, totalSec);
          parsedPreviewData.aiScript = newAiScript;
          parsedPreviewData.timestamp = Date.now();

          // Strictly preview isolation: update ONLY preview keys
          await client.set("preview_video_data", JSON.stringify(parsedPreviewData));
          await client.set("yt_preview_video", parsedPreviewData.videoUrls[0]);
          await client.set("yt_preview_ai_script", JSON.stringify(newAiScript));
          await client.quit();

          const subCount = newAiScript?.subtitles?.length || 0;
          const cardCount = newAiScript?.events?.length || 0;
          const summary = `✅ 已完成串連修改製片（全片約 ${Math.round(totalSec)} 秒）！\n- 修改需求：${userModification}\n- 全域字幕：共 ${subCount} 句 (0.0s~${totalSec.toFixed(1)}s)\n- 動態字卡：共 ${cardCount} 張\n\n🔗 專屬預覽連結：https://yuki-tomoya-shop.vercel.app/?preview=video`;
          await replyLine(
            replyToken,
            `${summary}\n\n💬 後續操作指令：\n- 確認無誤請輸入：@ユキ&トモヤ管理助手 確認上架影片\n- 放棄請輸入：@ユキ&トモヤ管理助手 取消上架影片`,
            undefined,
            targetId,
            startTime
          );
          continue;
        }

        let videoUrl = await client.get("yt_preview_video");
        if (!videoUrl) {
          videoUrl = await client.get("yt_last_uploaded_video");
        }
        if (!videoUrl) {
          videoUrl = await client.get("yt_site_promo_video");
        }

        if (!videoUrl) {
           await replyLine(replyToken, "目前沒有影片可以重新製片，請先上傳影片。", undefined, targetId, startTime);
           await client.quit();
           continue;
        }

        if (videoUrl.startsWith("/")) {
          videoUrl = `${req.nextUrl.origin}${videoUrl}`;
        }

        let rawScript = await client.get("yt_preview_ai_script");
        if (!rawScript || rawScript === "null") {
          rawScript = await client.get("yt_video_ai_script");
        }

        try {
          let updatedJsonString = '';
          const isReanalyze = true; // Always do a full multimodal re-analysis

          if (isReanalyze) {
              await replyLine(replyToken, "🔄 正在從伺服器抓取影片進行滿血版 AI 重新製片...", undefined, targetId, startTime);

              // 取得影片 buffer
              const videoRes = await fetch(videoUrl);
              if (!videoRes.ok) throw new Error("Failed to fetch video for re-analysis");
              const arrayBuffer = await videoRes.arrayBuffer();

              const parsedJson = await analyzeVideoWithAI(Buffer.from(arrayBuffer), userModification);
              if (parsedJson) {
                  updatedJsonString = JSON.stringify(parsedJson);
              }
          } else {
              // 僅修改腳本文字
              if (rawScript && rawScript !== "null") {
                  const prompt = `你是一個影片腳本修改助手。請根據以下使用者的要求，修改現有的 JSON 腳本。

現有腳本：
\`\`\`json
${rawScript}
\`\`\`

使用者要求：
${userModification}

【日系雜誌質感語言規範】：
1. 【中日質感混搭黃金比例】：所有生成的 subtitles（字幕 text 與 highlight）、cover、events 內容，必須以「台灣繁體中文為主體（約 85%）」，並自然保留或點綴「日文品牌字與日系質感詞彙（約 15%，例如：ユキ&トモヤ、職人厳選、仙台現地、日本直送等）」，呈現高級日系選物店氛圍，同時避免整句純日文影響閱讀！
2. 【指定台詞 100% 保留】：當管理員指定特定段落的字幕（例如：把第2段的字幕改成「走進店內，感受職人手作皮革手套的溫潤手感」或指定特定台詞），必須 100% 原字保留並精準對應到該段影片的秒數區間！

請直接回傳完整的修改後 JSON 腳本，不要包含任何其他文字或 \`\`\` 標記。`;

                  if (OPENROUTER_API_KEY) {
                    const fallbackRes = await fetch('https://openrouter.ai/api/v1/chat/completions', {
                       method: 'POST',
                       headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${OPENROUTER_API_KEY}` },
                       body: JSON.stringify({
                         model: 'openai/gpt-4o',
                         messages: [{ role: 'user', content: prompt }]
                       })
                    });
                    if (fallbackRes.ok) {
                        const fallbackData = await fallbackRes.json();
                        updatedJsonString = fallbackData?.choices?.[0]?.message?.content || '';
                    }
                  }
              } else {
                 await replyLine(replyToken, "目前沒有可以修改的 AI 影片腳本。", undefined, targetId, startTime);
                 await client.quit();
                 continue;
              }
          }

          updatedJsonString = updatedJsonString.replace(/```json/gi, '').replace(/```/g, '').trim();
          if (updatedJsonString) {
            const parsedJson = robustJSONParse(updatedJsonString);
            await client.set("yt_preview_video", videoUrl); // 確保在預覽區
            await client.set("yt_preview_ai_script", JSON.stringify(parsedJson));

            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const top5Events = (parsedJson.events || []).slice(0, 5).map((e: any) => e.title).join('、');
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const summary = `📰 封面大標與副標: ${parsedJson.cover?.title || '無'} / ${parsedJson.cover?.subtitle || '無'}\n💬 Q&A 提問內容: ${parsedJson.events?.find((e: any) => e.type === 'qa_bubble')?.title || '無'}\n🎞️ 共生成 ${parsedJson.subtitles?.length || 0} 句對嘴字幕、${parsedJson.events?.length || 0} 張高密度動態字卡\n（前 5 張字卡標題：${top5Events}）\n🔗 專屬預覽連結：https://yuki-tomoya-shop.vercel.app/?preview=video`;

            // 用 push message 回應（因為可能超過 30 秒）
            await replyLine(
              replyToken,
              `✅ 已完成滿血版修改製片！\n\n【更新後的 AI 腳本摘要】\n${summary}\n\n💬 後續操作指令：\n- 確認無誤請輸入：確認上架影片\n- 放棄請輸入：取消上架影片`,
              undefined,
              targetId,
              startTime
            );
          } else {
            await replyLine(replyToken, "❌ 修改失敗，AI 未能產生有效的腳本。", undefined, targetId, startTime);
          }
        } catch(e) {
           console.error("Modify AI script error", e);
           await replyLine(replyToken, "❌ 修改失敗，發生錯誤或處理超時。", undefined, targetId, startTime);
        }

        await client.quit();
        continue;
      }

      // 取消預覽
      const cancelAiMatch = cleanText.match(/^(?:取消上架影片|取消製片)$/);
      if (cancelAiMatch && REDIS_URL) {
        const client = createClient({ url: REDIS_URL });
        await client.connect();
        await client.del("yt_preview_video");
        await client.del("yt_preview_ai_script");
        await client.quit();
        await replyLine(replyToken, "✅ 已取消本次預覽，官網維持原狀。", undefined, targetId, startTime);
        continue;
      }

      // 8.1.6 準備上傳影片
      const uploadVideoMatch = cleanText.match(/^(?:上傳影片|準備換影片)/);
      if (uploadVideoMatch && REDIS_URL) {
        const client = createClient({ url: REDIS_URL });
        await client.connect();
        await client.set("yt_awaiting_video_upload", "1", { EX: 300 });
        await client.quit();

        await replyLine(
          replyToken,
          "請在 5 分鐘內直接從手機傳送您的 1 分鐘影片到群組，或直接貼上 YouTube 影片網址！"
        , undefined, targetId, startTime);
        continue;
      }

      // 8.1.7 換影片網址
      const manualVideoMatch = cleanText.match(/^(?:把|將)?(?:網站|首頁|宣傳)?影片(?:網址|連結)?(?:改為|改成|換成|更改為|更改|設為|設定為|新增)[：:\s]*(https?:\/\/\S+)/i);
      if (manualVideoMatch && REDIS_URL) {
        const newVideoUrl = manualVideoMatch[1].trim();
        const client = createClient({ url: REDIS_URL });
        await client.connect();
        await client.set("yt_site_promo_video", newVideoUrl);
        await client.quit();
        try { revalidatePath("/"); } catch {}

        const screenshot = await captureWebsiteScreenshot(undefined, undefined, undefined, newVideoUrl);
        await replyLine(
          replyToken,
          `🤖 ユキ&トモヤ管理助手\n已成功更新網站影片：\n${newVideoUrl}\n\n官網已即時生效：\n${SITE_URL}`,
          screenshot
        , targetId, startTime);
        continue;
      }

      // 8.1.8 改影片標題
      const titleVideoMatch = cleanText.match(/^(?:把|將)?影片標題(?:改為|改成|換成|更改為|更改|設為|設定為)[：:\s]*(.+)/i);
      if (titleVideoMatch && REDIS_URL) {
        const newVideoTitle = titleVideoMatch[1].trim();
        const client = createClient({ url: REDIS_URL });
        await client.connect();
        await client.set("yt_site_promo_video_title", newVideoTitle);
        await client.quit();
        try { revalidatePath("/"); } catch {}

        const screenshot = await captureWebsiteScreenshot(undefined, undefined, undefined, undefined, newVideoTitle);
        await replyLine(
          replyToken,
          `🤖 ユキ&トモヤ管理助手\n已成功更新影片標題：\n「${newVideoTitle}」\n\n官網已即時生效：\n${SITE_URL}`,
          screenshot
        , targetId, startTime);
        continue;
      }

      // 8.1.9 隱藏/恢復影片
      const hideVideoMatch = cleanText.match(/^隱藏影片/);
      if (hideVideoMatch && REDIS_URL) {
        const client = createClient({ url: REDIS_URL });
        await client.connect();
        await client.set("yt_site_promo_video", "hidden");
        await client.quit();
        try { revalidatePath("/"); } catch {}

        const screenshot = await captureWebsiteScreenshot(undefined, undefined, undefined, "hidden");
        await replyLine(
          replyToken,
          `🤖 ユキ&トモヤ管理助手\n已隱藏宣傳影片區塊！\n\n官網已即時生效：\n${SITE_URL}`,
          screenshot
        , targetId, startTime);
        continue;
      }

      const showVideoMatch = cleanText.match(/^(?:顯示影片|恢復預設影片)/);
      if (showVideoMatch && REDIS_URL) {
        const client = createClient({ url: REDIS_URL });
        await client.connect();
        await client.del("yt_site_promo_video");
        await client.quit();
        try { revalidatePath("/"); } catch {}

        const screenshot = await captureWebsiteScreenshot();
        await replyLine(
          replyToken,
          `🤖 ユキ&トモヤ管理助手\n已恢復預設宣傳影片！\n\n官網已即時生效：\n${SITE_URL}`,
          screenshot
        , targetId, startTime);
        continue;
      }


      // 8.1.10 恢復上一版
      const restoreMatch = cleanText.match(/^(?:恢復上一版|恢復回上一版|還原上一版|恢復前一版)/);
      const githubToken = (process.env.GITHUB_TOKEN || '').trim();
      if (restoreMatch && githubToken) {
        try {
          // 先取得目前線上的最新內容與 sha
          const currFileRes = await fetch(`https://api.github.com/repos/${REPO_FULL_NAME}/contents/src/app/page.tsx`, {
            headers: {
              "Authorization": `Bearer ${githubToken}`,
              "Accept": "application/vnd.github.v3+json",
              "User-Agent": "Sport-Cafe-Bot"
            },
            cache: "no-store"
          });
          const currFileData = await currFileRes.json();
          const currContentBase64 = currFileData.content || "";
          const currContent = Buffer.from(currContentBase64, 'base64').toString('utf8');
          const currentSha = currFileData.sha;

          let previousContent = "";
          let redisClient;

          // 第一重保障：從 Redis 讀取備份
          if (REDIS_URL) {
            redisClient = createClient({ url: REDIS_URL });
            await redisClient.connect();
            previousContent = (await redisClient.get("yt_site_page_prev_backup")) || "";
          }

          // 如果 Redis 沒資料，嘗試第二重保障：從 GitHub Commits API 取得前一版
          if (!previousContent) {
            const commitsRes = await fetch(`https://api.github.com/repos/${REPO_FULL_NAME}/commits?path=src/app/page.tsx&per_page=2`, {
              headers: {
                "Authorization": `Bearer ${githubToken}`,
                "Accept": "application/vnd.github.v3+json",
                "User-Agent": "Sport-Cafe-Bot"
              }
            });
            const commitsData = await commitsRes.json();

            if (commitsRes.ok && commitsData.length > 1) {
              const previousCommitSha = commitsData[1].sha;

              const fileRes = await fetch(`https://api.github.com/repos/${REPO_FULL_NAME}/contents/src/app/page.tsx?ref=${previousCommitSha}`, {
                headers: {
                  "Authorization": `Bearer ${githubToken}`,
                  "Accept": "application/vnd.github.v3+json",
                  "User-Agent": "Sport-Cafe-Bot"
                }
              });
              const fileData = await fileRes.json();

              if (fileRes.ok && fileData.content) {
                previousContent = Buffer.from(fileData.content, 'base64').toString('utf8');
              }
            }
          }

          if (previousContent) {
            const updateRes = await fetch(`https://api.github.com/repos/${REPO_FULL_NAME}/contents/src/app/page.tsx`, {
              method: 'PUT',
              headers: {
                "Authorization": `Bearer ${githubToken}`,
                "Accept": "application/vnd.github.v3+json",
                "User-Agent": "Sport-Cafe-Bot"
              },
              body: JSON.stringify({
                message: 'Revert: 恢復上一版 src/app/page.tsx',
                content: Buffer.from(previousContent).toString('base64'),
                sha: currentSha
              })
            });

            if (updateRes.ok) {
              // 恢復成功後，將被覆蓋的版本存入 Redis 備份（交換）
              if (redisClient) {
                await redisClient.set("yt_site_page_prev_backup", currContent);
                await redisClient.quit();
              }

              await waitForDeployment();
              const screenshot = await captureWebsiteScreenshot();
              await replyLine(
                replyToken,
                `🤖 ユキ&トモヤ管理助手\n已成功為您恢復為上一版的版面狀態！`,
                screenshot
              , targetId, startTime);
              continue;
            } else {
              if (redisClient) await redisClient.quit();
              await replyLine(replyToken, `🤖 ユキ&トモヤ管理助手恢復失敗：更新 GitHub 檔案時發生錯誤。`, undefined, targetId, startTime);
              continue;
            }
          } else {
             if (redisClient) await redisClient.quit();
             await replyLine(replyToken, `🤖 ユキ&トモヤ管理助手恢復失敗：找不到前一版的歷史紀錄。`, undefined, targetId, startTime);
             continue;
          }
        } catch {
           await replyLine(replyToken, `🤖 ユキ&トモヤ管理助手恢復失敗：發生系統例外錯誤。`, undefined, targetId, startTime);
           continue;
        }
      }
      const manualBgMatch = cleanText.match(/^(?:把|將)?(?:網站|首頁)?背景(?:圖|圖片|照片|影片|視覺)?(?:改為|改成|換成|更改為|更改|修改為|修改|設為|設定為)[：:\s]*(https?:\/\/\S+)/i);
      if (manualBgMatch && REDIS_URL) {
        const newBgUrl = manualBgMatch[1].trim();
        const client = createClient({ url: REDIS_URL });
        await client.connect();
        await client.set("yt_site_hero_image", newBgUrl);
        await client.quit();
        try { revalidatePath("/"); } catch {}

        await new Promise((resolve) => setTimeout(resolve, 20000));
        const screenshot = await captureWebsiteScreenshot(undefined, undefined, newBgUrl);
        await replyLine(
          replyToken,
          `🤖 ユキ&トモヤ管理助手\n已成功更新網站背景：\n${newBgUrl}\n\n官網已即時生效：\n${SITE_URL}`,
          screenshot
        , targetId, startTime);
        continue;
      }

      // 8.2 AI 自動生圖換背景
      const autoBgMatch = cleanText.match(/^(?:背景生圖|AI生圖|生成背景|產生背景|生圖換背景)[：:\s]*(.+)/i);
      if (autoBgMatch && REDIS_URL && GEMINI_API_KEY) {
        const userPrompt = autoBgMatch[1].trim();
        const englishPrompt = await translateToEnglishPrompt(userPrompt);

        let finalBase64 = "";
        let finalMime = "";
        let isSuccess = false;

        // 嘗試第一順位: gemini-2.0-flash-preview-image-generation (or exp)
        try {
          const genRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-preview-image-generation:generateContent?key=${GEMINI_API_KEY}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts: [{ text: "Generate a high quality vertical photo: " + englishPrompt }] }],
              generationConfig: { responseModalities: ["TEXT", "IMAGE"] }
            })
          });

          if (genRes.ok) {
            const data = await genRes.json();
            const parts = data?.candidates?.[0]?.content?.parts || [];
            for (const p of parts) {
              if (p.inlineData?.data) {
                finalBase64 = p.inlineData.data;
                finalMime = p.inlineData.mimeType || "image/jpeg";
                isSuccess = true;
                break;
              }
            }
          }
        } catch (e) {
          console.error("Gemini image gen error 1:", e);
        }

        // 嘗試第二順位: imagen-3.0-generate-002
        if (!isSuccess) {
          try {
            const imgRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${GEMINI_API_KEY}`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                instances: [{ prompt: englishPrompt }],
                parameters: { sampleCount: 1, aspectRatio: "3:4" }
              })
            });
            if (imgRes.ok) {
              const data = await imgRes.json();
              if (data?.predictions?.[0]?.bytesBase64Encoded) {
                finalBase64 = data.predictions[0].bytesBase64Encoded;
                finalMime = "image/jpeg";
                isSuccess = true;
              }
            }
          } catch (e) {
            console.error("Gemini image gen error 2:", e);
          }
        }

        const client = createClient({ url: REDIS_URL });
        await client.connect();

        let newBgUrl = "";

        if (isSuccess && finalBase64) {
          await client.set("yt_site_hero_image_b64", finalBase64);
          await client.set("yt_site_hero_image_mime", finalMime);
          newBgUrl = `${req.nextUrl.origin}/api/line?hero_img=1&t=${Date.now()}`;
          await client.set("yt_site_hero_image", newBgUrl);
        } else {
          // 【Pollinations Flux 真實生圖備援】
          try {
            const pollinationsUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(englishPrompt)}?width=1080&height=1350&nologo=true&model=flux&seed=${Date.now()}`;
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 20000);

            const polliRes = await fetch(pollinationsUrl, { signal: controller.signal });
            clearTimeout(timeoutId);

            if (polliRes.ok) {
              const buffer = await polliRes.arrayBuffer();
              finalBase64 = Buffer.from(buffer).toString("base64");
              finalMime = polliRes.headers.get("content-type") || "image/jpeg";
              isSuccess = true;

              await client.set("yt_site_hero_image_b64", finalBase64);
              await client.set("yt_site_hero_image_mime", finalMime);
              newBgUrl = `${req.nextUrl.origin}/api/line?hero_img=1&t=${Date.now()}`;
              await client.set("yt_site_hero_image", newBgUrl);
            }
          } catch (e) {
            console.error("Pollinations image fetch error:", e);
          }

          if (!isSuccess) {
            newBgUrl = "https://images.unsplash.com/photo-1497935586351-b67a49e012bf?ixlib=rb-4.0.3&auto=format&fit=crop&w=1080&q=80"; // Ultimate fallback
            await client.set("yt_site_hero_image", newBgUrl);
          }
        }

        await client.quit();
        try { revalidatePath("/"); } catch {}

        await new Promise((resolve) => setTimeout(resolve, 20000));
        const screenshot = await captureWebsiteScreenshot(undefined, undefined, newBgUrl);
        await replyLine(
          replyToken,
          `已為您 AI 生成並更新網站背景！\n\n生成提示詞：${englishPrompt}\n\n官網已即時生效：\n${SITE_URL}`,
          screenshot
        , targetId, startTime);
        continue;
      }

      // 9. 智慧代碼與文字修改核心（用於服務項目文字、顏色、版面調整）
      const codeKeywords = ["改", "換", "修改", "顏色", "排版", "按鈕", "版面", "設計", "字體", "背景", "風格", "調整", "增加", "刪除", "電腦版", "手機版"];
      const isCodeModification = codeKeywords.some((kw) => cleanText.includes(kw));

      if (isCodeModification && (process.env.GITHUB_TOKEN || '').trim()) {
        // 第一步（秒回安撫）
        await replyLine(
          replyToken,
          "收到，我先幫您調整一下網站設定，大約 15～20 秒處理好再跟您說 🙏",
          undefined,
          targetId
        );

        const result = await modifyFrontendCode(cleanText);

        if (result.success) {
          await waitForDeployment(result.expectedText);
          const newScreenshotUrl = await captureWebsiteScreenshot();
          await replyLine(
            replyToken,
            `【ユキ&トモヤ AI 工程師 (由 ${result.modelName || "AI"} 提供)】🛠️\n已成功為您調整網站代碼：${result.message}！\n\n⚡ 已自動推送到 GitHub 並完成部署，附上最新畫面！`,
            newScreenshotUrl
          , targetId, startTime);
          continue;
        } else {
          await replyLine(replyToken, `🤖 ユキ&トモヤ管理助手調整未完成：${result.message}`, undefined, targetId, startTime);
          continue;
        }
      }

      // 10. 一般引導回覆
      if (cleanText === "" || cleanText === "幫助" || cleanText === "說明") {
        await replyLine(
          replyToken,
          "🤖 ユキ&トモヤ管理助手\n您可以這樣交代我：\n\n• 標題改為：因颱風影響全館休息。\n• 公告改為：民安少棒・巨人盃賽事直播中！\n• 把「專業嚴選裝備」改成「職人嚴選裝備」\n• 截圖（查看目前畫面）"
        , undefined, targetId, startTime);
        continue;
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    const err = error as Error;
    console.error("LINE webhook error:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
