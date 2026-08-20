import { readAll, writeAll } from "../../lib/sheets";

export default async function handler(req, res) {
  try {
    if (req.method === "GET") {
      const data = await readAll();
      return res.status(200).json(data);
    }
    if (req.method === "POST") {
      const data = req.body;
      await writeAll(data);
      return res.status(200).json({ ok: true });
    }
    res.setHeader("Allow", ["GET", "POST"]);
    return res.status(405).end(`Method ${req.method} not allowed`);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: err.message || "Something went wrong talking to Google Sheets." });
  }
}
