import ytdl from "ytdl-core";
import crypto from "crypto";
import axios from "axios";
import fs from "fs";
import { tmpdir } from "os";
import path from "path";

const HOST = "identify-us-west-2.acrcloud.com";
const ACCESS_KEY = "1d91a3a2d43a28780d41e55166b42046";
const ACCESS_SECRET = "oWuOYfnRI8r2QfelslPMb1ZWG0FMBidwb0TE6uXm";

export default async function handler(req, res) {
  try {
    if (req.method !== "POST") {
      return res.status(405).json({ error: "Method not allowed" });
    }

    const { youtube_url } = req.body;
    if (!youtube_url) {
      return res.status(400).json({ error: "youtube_url is required" });
    }

    // STEP 1: Download the audio temporarily
    const filePath = path.join(tmpdir(), `${Date.now()}.mp3`);
    const audioStream = ytdl(youtube_url, { filter: "audioonly", quality: "highestaudio" });
    const writeStream = fs.createWriteStream(filePath);
    audioStream.pipe(writeStream);
    await new Promise((resolve, reject) => {
      writeStream.on("finish", resolve);
      writeStream.on("error", reject);
    });

    // STEP 2: Read file into base64
    const fileBuffer = fs.readFileSync(filePath);
    const base64Audio = fileBuffer.toString("base64");

    // STEP 3: Create ACRCloud signature
    const timestamp = Math.floor(Date.now() / 1000);
    const stringToSign = ["POST", "/v1/identify", ACCESS_KEY, "1", timestamp].join("\n");
    const signature = crypto.createHmac("sha1", ACCESS_SECRET).update(stringToSign).digest("base64");

    // STEP 4: Send to ACRCloud
    const formData = new URLSearchParams({
      sample: base64Audio,
      access_key: ACCESS_KEY,
      data_type: "audio",
      signature_version: "1",
      signature,
      timestamp
    });

    const acrResponse = await axios.post(`https://${HOST}/v1/identify`, formData, {
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      maxBodyLength: Infinity
    });

    fs.unlinkSync(filePath); // cleanup

    return res.status(200).json({ result: acrResponse.data });
  } catch (err) {
    console.error("MixID Error:", err.message);
    return res.status(500).json({ error: err.message });
  }
}
