/** 笔记库、独立笔记与本地整理结果的数据访问。 */
import crypto from "node:crypto";
import { normalizeStandaloneNoteContent } from "../../note-content.mjs";
import { assertEditVersion, nextEditTimestamp } from "../../edit-conflict.mjs";

const standaloneNoteTypes = new Set(["markdown", "text", "word"]);
const noteTargetTypes = new Set(["document", "article", "paper", "standalone"]);
const reservedFolderNames = new Set(["全部笔记", "未归档"]);

function normalizeStandaloneNoteType(value) {
  const type = String(value || "").trim().toLowerCase();
  if (!standaloneNoteTypes.has(type)) throw new TypeError("不支持这种笔记类型。");
  return type;
}

function standaloneNoteTitle(type) {
  return {
    markdown: "未命名 Markdown 笔记",
    text: "未命名纯文本笔记",
    word: "未命名 Word 笔记",
  }[type];
}

function normalizeNoteFolderName(value) {
  const name = String(value || "").replace(/\s+/g, " ").trim();
  if (!name) throw new TypeError("文件夹名称不能为空。");
  if (name.length > 80) throw new TypeError("文件夹名称不能超过 80 个字符。");
  if (reservedFolderNames.has(name)) throw new TypeError("这个名称由笔记库保留，请换一个名称。");
  return name;
}

function mapNoteFolder(row) {
  return row ? {
    id: row.id,
    name: row.name,
    sortOrder: Number(row.sort_order) || 0,
    noteCount: Number(row.note_count) || 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  } : null;
}

function parseNoteTags(value) {
  try {
    const tags = JSON.parse(value || "[]");
    return Array.isArray(tags) ? tags.map((tag) => String(tag || "").trim()).filter(Boolean).slice(0, 5) : [];
  } catch {
    return [];
  }
}

/** 正文指纹只随标题或笔记正文变化，不受阅读进度和打开时间影响。 */
export function createNoteOrganizationHash(note) {
  const payload = JSON.stringify([
    String(note?.title || "").replace(/\s+/g, " ").trim(),
    String(note?.noteText ?? note?.contentText ?? "").replace(/\r\n/g, "\n").trim(),
  ]);
  return crypto.createHash("sha256").update(payload).digest("hex");
}

function mapStandaloneNote(row) {
  if (!row) return null;
  let contentData = {};
  try {
    contentData = JSON.parse(row.content_json || "{}");
  } catch {}
  return {
    id: row.id,
    targetType: "standalone",
    targetId: row.id,
    noteType: row.note_type,
    title: row.title || standaloneNoteTitle(row.note_type),
    category: "独立笔记",
    noteText: row.content_text || "",
    contentText: row.content_text || "",
    contentData,
    annotationCount: 0,
    folderId: row.folder_id || null,
    organizationSummary: row.organization_summary || "",
    tags: parseNoteTags(row.organization_tags_json),
    organizationHash: row.organization_content_hash || "",
    organizationSource: row.organization_source || "",
    organizedAt: row.organization_organized_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * 用共享 SQLite 连接创建笔记仓储。仓储本身不创建连接，也不执行表结构迁移。
 *
 * @param {import("node:sqlite").DatabaseSync} database 进程内唯一数据库连接。
 */
export function createNoteStore(database) {
  function listNoteFolders() {
    return database.prepare(`
      SELECT f.*, COUNT(CASE WHEN
        (i.target_type = 'standalone' AND EXISTS (
          SELECT 1 FROM standalone_notes n WHERE n.id = i.target_id
        )) OR (i.target_type IN ('document', 'article', 'paper') AND EXISTS (
          SELECT 1 FROM reading_states rs
          WHERE rs.target_type = i.target_type AND rs.target_id = i.target_id AND TRIM(rs.note_text) <> ''
        )) THEN 1 END) AS note_count
      FROM note_folders f
      LEFT JOIN note_folder_items i ON i.folder_id = f.id
      GROUP BY f.id
      ORDER BY f.sort_order, f.name COLLATE NOCASE, f.id
    `).all().map(mapNoteFolder);
  }

  function getNoteFolder(folderId) {
    return mapNoteFolder(database.prepare(`
      SELECT f.*, COUNT(CASE WHEN
        (i.target_type = 'standalone' AND EXISTS (
          SELECT 1 FROM standalone_notes n WHERE n.id = i.target_id
        )) OR (i.target_type IN ('document', 'article', 'paper') AND EXISTS (
          SELECT 1 FROM reading_states rs
          WHERE rs.target_type = i.target_type AND rs.target_id = i.target_id AND TRIM(rs.note_text) <> ''
        )) THEN 1 END) AS note_count
      FROM note_folders f
      LEFT JOIN note_folder_items i ON i.folder_id = f.id
      WHERE f.id = ?
      GROUP BY f.id
    `).get(String(folderId || "")));
  }

  function createNoteFolder(name) {
    const normalizedName = normalizeNoteFolderName(name);
    if (database.prepare("SELECT 1 FROM note_folders WHERE name = ? COLLATE NOCASE").get(normalizedName)) {
      throw new TypeError("已经存在同名笔记文件夹。");
    }
    const id = `note_folder_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    database.prepare(`INSERT INTO note_folders(id, name, sort_order, created_at, updated_at)
      VALUES (?, ?, 0, ?, ?)`)
      .run(id, normalizedName, now, now);
    return getNoteFolder(id);
  }

  function renameNoteFolder(folderId, name) {
    const id = String(folderId || "").trim();
    if (!getNoteFolder(id)) return null;
    const normalizedName = normalizeNoteFolderName(name);
    if (database.prepare("SELECT 1 FROM note_folders WHERE name = ? COLLATE NOCASE AND id <> ?").get(normalizedName, id)) {
      throw new TypeError("已经存在同名笔记文件夹。");
    }
    database.prepare("UPDATE note_folders SET name = ?, updated_at = ? WHERE id = ?")
      .run(normalizedName, new Date().toISOString(), id);
    return getNoteFolder(id);
  }

  function deleteNoteFolder(folderId) {
    return Number(database.prepare("DELETE FROM note_folders WHERE id = ?").run(String(folderId || "")).changes) > 0;
  }

  function noteTargetExists(targetType, targetId) {
    if (targetType === "standalone") {
      return Boolean(database.prepare("SELECT 1 FROM standalone_notes WHERE id = ?").get(targetId));
    }
    return Boolean(database.prepare(`SELECT 1 FROM reading_states
      WHERE target_type = ? AND target_id = ? AND TRIM(note_text) <> ''`).get(targetType, targetId));
  }

  function assignNoteToFolder(targetType, targetId, folderId = null) {
    const type = String(targetType || "").trim();
    const id = String(targetId || "").trim();
    const normalizedFolderId = String(folderId || "").trim();
    if (!noteTargetTypes.has(type) || !id || !noteTargetExists(type, id)) {
      throw new TypeError("找不到要归档的笔记。");
    }
    if (!normalizedFolderId) {
      database.prepare("DELETE FROM note_folder_items WHERE target_type = ? AND target_id = ?").run(type, id);
      return { targetType: type, targetId: id, folderId: null };
    }
    if (!getNoteFolder(normalizedFolderId)) throw new TypeError("找不到目标笔记文件夹。");
    const now = new Date().toISOString();
    database.prepare(`INSERT INTO note_folder_items(target_type, target_id, folder_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(target_type, target_id) DO UPDATE SET
        folder_id = excluded.folder_id,
        updated_at = excluded.updated_at`)
      .run(type, id, normalizedFolderId, now, now);
    return { targetType: type, targetId: id, folderId: normalizedFolderId };
  }

  function listReadingNotes({ query = "", targetType = "", folderId = "", updatedAfter = "", limit = 100, offset = 0 } = {}) {
    const normalizedQuery = String(query || "").trim().toLocaleLowerCase("zh-CN");
    const normalizedType = ["document", "article", "paper"].includes(targetType) ? targetType : "";
    const normalizedFolderId = String(folderId || "").trim();
    const safeLimit = Math.min(5000, Math.max(1, Number(limit) || 100));
    const safeOffset = Math.max(0, Number(offset) || 0);
    const rows = database.prepare(`
      SELECT rs.target_type, rs.target_id, rs.note_text, rs.note_html, rs.updated_at,
        nfi.folder_id, no.summary AS organization_summary, no.tags_json AS organization_tags_json,
        no.content_hash AS organization_content_hash, no.source AS organization_source,
        no.organized_at AS organization_organized_at,
        CASE rs.target_type
          WHEN 'document' THEN COALESCE(NULLIF(d.display_title, ''), d.title)
          WHEN 'article' THEN COALESCE(NULLIF(a.display_title, ''), NULLIF(a.translated_title, ''), a.title)
          WHEN 'paper' THEN COALESCE(NULLIF(p.title_zh, ''), p.title)
        END AS title,
        CASE rs.target_type
          WHEN 'document' THEN d.category
          WHEN 'article' THEN a.category
          WHEN 'paper' THEN p.category
        END AS category,
        (SELECT COUNT(*) FROM reading_annotations ra
          WHERE ra.target_type = rs.target_type AND ra.target_id = rs.target_id
            AND (TRIM(ra.quote_text) <> '' OR TRIM(ra.note_text) <> '')) AS annotation_count
      FROM reading_states rs
      LEFT JOIN documents d ON rs.target_type = 'document' AND rs.target_id = d.id
      LEFT JOIN articles a ON rs.target_type = 'article' AND rs.target_id = a.id
      LEFT JOIN papers p ON rs.target_type = 'paper' AND rs.target_id = p.id
      LEFT JOIN note_folder_items nfi ON nfi.target_type = rs.target_type AND nfi.target_id = rs.target_id
      LEFT JOIN note_organizations no ON no.target_type = rs.target_type AND no.target_id = rs.target_id
      WHERE TRIM(rs.note_text) <> ''
        AND (d.id IS NOT NULL OR a.id IS NOT NULL OR p.id IS NOT NULL)
        AND (? = '' OR rs.target_type = ?)
        AND (? = '' OR (? = 'unfiled' AND nfi.folder_id IS NULL) OR nfi.folder_id = ?)
        AND (? = '' OR rs.updated_at > ?)
        AND (? = '' OR LOWER(rs.note_text || ' ' || COALESCE(no.summary, '') || ' ' || COALESCE(no.tags_json, '') || ' ' || COALESCE(
          CASE rs.target_type
            WHEN 'document' THEN COALESCE(NULLIF(d.display_title, ''), d.title)
            WHEN 'article' THEN COALESCE(NULLIF(a.display_title, ''), NULLIF(a.translated_title, ''), a.title)
            WHEN 'paper' THEN COALESCE(NULLIF(p.title_zh, ''), p.title)
          END, '') || ' ' || COALESCE(
          CASE rs.target_type WHEN 'document' THEN d.category WHEN 'article' THEN a.category WHEN 'paper' THEN p.category END, ''
        )) LIKE ?)
      ORDER BY rs.updated_at DESC, rs.target_id
    `).all(
      normalizedType,
      normalizedType,
      normalizedFolderId,
      normalizedFolderId,
      normalizedFolderId,
      String(updatedAfter || ""),
      String(updatedAfter || ""),
      normalizedQuery,
      `%${normalizedQuery}%`,
    );
    const items = rows.slice(safeOffset, safeOffset + safeLimit).map((row) => ({
      targetType: row.target_type,
      targetId: row.target_id,
      title: row.title || "未命名资料",
      category: row.category || "未分类",
      noteText: row.note_text,
      noteHtml: row.note_html || "",
      folderId: row.folder_id || null,
      organizationSummary: row.organization_summary || "",
      tags: parseNoteTags(row.organization_tags_json),
      organizationHash: row.organization_content_hash || "",
      organizationSource: row.organization_source || "",
      organizedAt: row.organization_organized_at || null,
      annotationCount: Number(row.annotation_count) || 0,
      updatedAt: row.updated_at,
    }));
    return { items, total: rows.length, hasMore: safeOffset + items.length < rows.length };
  }

  function getStandaloneNote(id) {
    return mapStandaloneNote(
      database.prepare(`SELECT n.*, i.folder_id, no.summary AS organization_summary,
          no.tags_json AS organization_tags_json, no.content_hash AS organization_content_hash,
          no.source AS organization_source, no.organized_at AS organization_organized_at
        FROM standalone_notes n
        LEFT JOIN note_folder_items i ON i.target_type = 'standalone' AND i.target_id = n.id
        LEFT JOIN note_organizations no ON no.target_type = 'standalone' AND no.target_id = n.id
        WHERE n.id = ? LIMIT 1`).get(String(id || "")),
    );
  }

  function createStandaloneNote(noteType, folderId = null) {
    const type = normalizeStandaloneNoteType(noteType);
    const normalizedFolderId = String(folderId || "").trim();
    if (normalizedFolderId && !getNoteFolder(normalizedFolderId)) throw new TypeError("找不到目标笔记文件夹。");
    const id = `note_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const contentText = type === "markdown" ? "# 新笔记\n\n" : "";
    const contentData = type === "word" ? { html: "<p><br></p>" } : {};
    database.prepare(`
      INSERT INTO standalone_notes(id, note_type, title, content_text, content_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, type, standaloneNoteTitle(type), contentText, JSON.stringify(contentData), now, now);
    if (normalizedFolderId) assignNoteToFolder("standalone", id, normalizedFolderId);
    return getStandaloneNote(id);
  }

  function updateStandaloneNote(id, changes = {}) {
    const current = getStandaloneNote(id);
    if (!current) return null;
    assertEditVersion(changes, current);
    const safeChanges = current.noteType === "word" && changes.contentData !== undefined
      ? { ...changes, ...normalizeStandaloneNoteContent(current.noteType, changes) }
      : changes;
    const title = safeChanges.title === undefined
      ? current.title
      : String(safeChanges.title || "").replace(/\s+/g, " ").trim().slice(0, 240) || standaloneNoteTitle(current.noteType);
    const contentText = safeChanges.contentText === undefined
      ? current.contentText
      : String(safeChanges.contentText || "").slice(0, 2_000_000);
    const contentData = safeChanges.contentData === undefined
      ? current.contentData
      : safeChanges.contentData && typeof safeChanges.contentData === "object" && !Array.isArray(safeChanges.contentData)
        ? safeChanges.contentData
        : {};
    const serialized = JSON.stringify(contentData);
    if (Buffer.byteLength(serialized, "utf8") > 2_000_000) throw new TypeError("笔记结构数据过大。");
    const updatedAt = nextEditTimestamp(current.updatedAt);
    database.prepare(`UPDATE standalone_notes
      SET title = ?, content_text = ?, content_json = ?, updated_at = ? WHERE id = ?`)
      .run(title, contentText, serialized, updatedAt, current.id);
    return getStandaloneNote(current.id);
  }

  function deleteStandaloneNote(id, changes = {}) {
    const normalizedId = String(id || "");
    const current = getStandaloneNote(normalizedId);
    if (!current) return false;
    assertEditVersion(changes, current);
    database.exec("BEGIN IMMEDIATE");
    try {
      database.prepare("DELETE FROM note_folder_items WHERE target_type = 'standalone' AND target_id = ?").run(normalizedId);
      database.prepare("DELETE FROM note_organizations WHERE target_type = 'standalone' AND target_id = ?").run(normalizedId);
      const deleted = Number(database.prepare("DELETE FROM standalone_notes WHERE id = ?").run(normalizedId).changes) > 0;
      database.exec("COMMIT");
      return deleted;
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
  }

  function listStandaloneNotes({ query = "", noteType = "", folderId = "", updatedAfter = "", limit = 100, offset = 0 } = {}) {
    const normalizedQuery = String(query || "").trim().toLocaleLowerCase("zh-CN");
    const normalizedType = standaloneNoteTypes.has(noteType) ? noteType : "";
    const normalizedFolderId = String(folderId || "").trim();
    const safeLimit = Math.min(5000, Math.max(1, Number(limit) || 100));
    const safeOffset = Math.max(0, Number(offset) || 0);
    const rows = database.prepare(`SELECT n.*, i.folder_id, no.summary AS organization_summary,
        no.tags_json AS organization_tags_json, no.content_hash AS organization_content_hash,
        no.source AS organization_source, no.organized_at AS organization_organized_at
      FROM standalone_notes n
      LEFT JOIN note_folder_items i ON i.target_type = 'standalone' AND i.target_id = n.id
      LEFT JOIN note_organizations no ON no.target_type = 'standalone' AND no.target_id = n.id
      WHERE n.note_type IN ('markdown', 'text', 'word')
        AND (? = '' OR n.note_type = ?)
        AND (? = '' OR (? = 'unfiled' AND i.folder_id IS NULL) OR i.folder_id = ?)
        AND (? = '' OR n.updated_at > ?)
        AND (? = '' OR LOWER(n.title || ' ' || n.content_text || ' ' || COALESCE(no.summary, '') || ' ' || COALESCE(no.tags_json, '')) LIKE ?)
      ORDER BY n.updated_at DESC, n.id`).all(
      normalizedType,
      normalizedType,
      normalizedFolderId,
      normalizedFolderId,
      normalizedFolderId,
      String(updatedAfter || ""),
      String(updatedAfter || ""),
      normalizedQuery,
      `%${normalizedQuery}%`,
    );
    const items = rows.slice(safeOffset, safeOffset + safeLimit).map(mapStandaloneNote);
    return { items, total: rows.length, hasMore: safeOffset + items.length < rows.length };
  }

  function listAllNotes({ query = "", targetType = "", folderId = "", updatedAfter = "", limit = 100, offset = 0 } = {}) {
    const isReadingFilter = ["document", "article", "paper"].includes(targetType);
    const isStandaloneFilter = standaloneNoteTypes.has(targetType);
    const readingItems = isStandaloneFilter ? [] : listReadingNotes({
      query,
      targetType: isReadingFilter ? targetType : "",
      folderId,
      updatedAfter,
      limit: 5000,
    }).items;
    const standaloneItems = isReadingFilter ? [] : listStandaloneNotes({
      query,
      noteType: isStandaloneFilter ? targetType : "",
      folderId,
      updatedAfter,
      limit: 5000,
    }).items;
    const rows = [...readingItems, ...standaloneItems]
      .map((note) => ({
        ...note,
        organizationPending: Boolean(String(note.noteText || "").trim())
          && createNoteOrganizationHash(note) !== note.organizationHash,
      }))
      .sort((left, right) => String(right.updatedAt).localeCompare(String(left.updatedAt))
        || left.targetId.localeCompare(right.targetId));
    const safeLimit = Math.min(5000, Math.max(1, Number(limit) || 100));
    const safeOffset = Math.max(0, Number(offset) || 0);
    const items = rows.slice(safeOffset, safeOffset + safeLimit);
    return { items, total: rows.length, hasMore: safeOffset + items.length < rows.length };
  }

  /** 只返回标题或笔记正文真正发生变化的条目，阅读进度变化不会重复触发整理。 */
  function listPendingNoteOrganizations(limit = 5000) {
    const safeLimit = Math.min(5000, Math.max(1, Number(limit) || 5000));
    return listAllNotes({ limit: 5000 }).items
      .filter((note) => String(note.noteText || "").trim())
      .filter((note) => createNoteOrganizationHash(note) !== note.organizationHash)
      .slice(0, safeLimit);
  }

  /** 保存模型给出的文件夹、标签和内容说明；已有人工归档不会被自动覆盖。 */
  function saveNoteOrganizations(items, source = "deepseek") {
    const safeItems = Array.isArray(items) ? items : [];
    const organizedAt = new Date().toISOString();
    const saved = [];
    database.exec("BEGIN IMMEDIATE");
    try {
      for (const item of safeItems) {
        const targetType = String(item?.targetType || "").trim();
        const targetId = String(item?.targetId || "").trim();
        if (!noteTargetTypes.has(targetType) || !targetId || !noteTargetExists(targetType, targetId)) {
          throw new TypeError("智能整理结果包含不存在的笔记。");
        }
        const summary = String(item?.summary || "").replace(/\s+/g, " ").trim().slice(0, 160);
        const tags = [...new Set((Array.isArray(item?.tags) ? item.tags : [])
          .map((tag) => String(tag || "").replace(/\s+/g, " ").trim().slice(0, 24))
          .filter(Boolean))].slice(0, 5);
        const contentHash = String(item?.contentHash || "").trim().toLowerCase();
        if (!summary || tags.length === 0 || !/^[a-f0-9]{64}$/.test(contentHash)) {
          throw new TypeError("智能整理结果缺少说明、标签或正文指纹。");
        }
        const currentAssignment = database.prepare(`SELECT folder_id FROM note_folder_items
          WHERE target_type = ? AND target_id = ? LIMIT 1`).get(targetType, targetId);
        let folderId = currentAssignment?.folder_id || null;
        if (!folderId) {
          const folderName = normalizeNoteFolderName(item?.folderName);
          let folder = database.prepare("SELECT * FROM note_folders WHERE name = ? COLLATE NOCASE LIMIT 1").get(folderName);
          if (!folder) {
            createNoteFolder(folderName);
            folder = database.prepare("SELECT * FROM note_folders WHERE name = ? COLLATE NOCASE LIMIT 1").get(folderName);
          }
          folderId = folder.id;
          assignNoteToFolder(targetType, targetId, folderId);
        }
        database.prepare(`INSERT INTO note_organizations(
          target_type, target_id, content_hash, summary, tags_json, source, organized_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(target_type, target_id) DO UPDATE SET
          content_hash = excluded.content_hash,
          summary = excluded.summary,
          tags_json = excluded.tags_json,
          source = excluded.source,
          organized_at = excluded.organized_at,
          updated_at = excluded.updated_at`).run(
          targetType,
          targetId,
          contentHash,
          summary,
          JSON.stringify(tags),
          String(source || "deepseek").slice(0, 40),
          organizedAt,
          organizedAt,
        );
        saved.push({ targetType, targetId, folderId, summary, tags, contentHash, organizedAt });
      }
      database.exec("COMMIT");
      return saved;
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
  }

  function listRecentNoteOrganizations(limit = 12) {
    return listAllNotes({ limit: 5000 }).items
      .filter((note) => note.organizedAt)
      .sort((left, right) => String(right.organizedAt).localeCompare(String(left.organizedAt))
        || left.targetId.localeCompare(right.targetId))
      .slice(0, Math.min(100, Math.max(1, Number(limit) || 12)));
  }

  function getNoteLibrarySummary() {
    const reading = database.prepare(`
      SELECT COUNT(*) AS note_count, COUNT(DISTINCT target_type || ':' || target_id) AS source_count,
        MAX(updated_at) AS latest_note_at
      FROM reading_states WHERE TRIM(note_text) <> ''
    `).get();
    const standalone = database.prepare(`SELECT COUNT(*) AS note_count, MAX(updated_at) AS latest_note_at
      FROM standalone_notes WHERE note_type IN ('markdown', 'text', 'word')`).get();
    const organization = database.prepare(`SELECT MAX(no.organized_at) AS organized_at FROM note_organizations no
      WHERE (no.target_type = 'standalone' AND EXISTS (
        SELECT 1 FROM standalone_notes n WHERE n.id = no.target_id
      )) OR (no.target_type IN ('document', 'article', 'paper') AND EXISTS (
        SELECT 1 FROM reading_states rs
        WHERE rs.target_type = no.target_type AND rs.target_id = no.target_id AND TRIM(rs.note_text) <> ''
      ))`).get();
    const assigned = database.prepare(`SELECT COUNT(*) AS note_count FROM note_folder_items i
      WHERE (i.target_type = 'standalone' AND EXISTS (
        SELECT 1 FROM standalone_notes n WHERE n.id = i.target_id
      )) OR (i.target_type IN ('document', 'article', 'paper') AND EXISTS (
        SELECT 1 FROM reading_states rs
        WHERE rs.target_type = i.target_type AND rs.target_id = i.target_id AND TRIM(rs.note_text) <> ''
      ))`).get();
    const latestNoteAt = [reading?.latest_note_at, standalone?.latest_note_at].filter(Boolean).sort().at(-1) || null;
    return {
      noteCount: (Number(reading?.note_count) || 0) + (Number(standalone?.note_count) || 0),
      sourceCount: (Number(reading?.source_count) || 0) + (Number(standalone?.note_count) || 0),
      latestNoteAt,
      lastOrganizedAt: organization?.organized_at || null,
      folderCount: listNoteFolders().length,
      unfiledCount: Math.max(0, (Number(reading?.note_count) || 0) + (Number(standalone?.note_count) || 0)
        - (Number(assigned?.note_count) || 0)),
    };
  }

  function getNoteOrganizationSettings() {
    const row = database.prepare("SELECT value FROM settings WHERE key = ? LIMIT 1").get("notes.organization.schedule");
    const defaults = {
      enabled: true,
      frequency: "weekly",
      weekday: 0,
      time: "21:00",
      semanticEnabled: false,
      lastRunAt: null,
      nextRunAt: null,
    };
    try {
      const saved = JSON.parse(row?.value || "{}");
      return { ...defaults, ...saved };
    } catch {
      return defaults;
    }
  }

  function updateNoteOrganizationSettings(changes = {}) {
    const current = getNoteOrganizationSettings();
    const frequency = ["daily", "weekly"].includes(changes.frequency) ? changes.frequency : current.frequency;
    const weekday = Math.min(6, Math.max(0, Number(changes.weekday ?? current.weekday) || 0));
    const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(changes.time || ""))
      ? String(changes.time)
      : current.time;
    const next = {
      enabled: changes.enabled === undefined ? Boolean(current.enabled) : Boolean(changes.enabled),
      frequency,
      weekday,
      time,
      semanticEnabled: changes.semanticEnabled === undefined
        ? Boolean(current.semanticEnabled)
        : Boolean(changes.semanticEnabled),
      lastRunAt: changes.lastRunAt === undefined ? current.lastRunAt : changes.lastRunAt,
      nextRunAt: changes.nextRunAt === undefined ? current.nextRunAt : changes.nextRunAt,
    };
    database.prepare(`INSERT INTO settings(key, value, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at`)
      .run("notes.organization.schedule", JSON.stringify(next), new Date().toISOString());
    return next;
  }

  function createNoteDigest({ periodStart = null, periodEnd, notes, digest }) {
    const createdAt = new Date().toISOString();
    const id = `note_digest_${crypto.randomUUID()}`;
    const sourceCount = new Set(notes.map((item) => `${item.targetType}:${item.targetId}`)).size;
    database.prepare(`
      INSERT INTO note_digests(id, period_start, period_end, note_count, source_count, digest_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, periodStart, periodEnd, notes.length, sourceCount, JSON.stringify(digest), createdAt);
    return { id, periodStart, periodEnd, noteCount: notes.length, sourceCount, digest, createdAt };
  }

  function listNoteDigests(limit = 12) {
    return database.prepare("SELECT * FROM note_digests ORDER BY created_at DESC LIMIT ?")
      .all(Math.min(100, Math.max(1, Number(limit) || 12)))
      .map((row) => {
        let digest = {};
        try {
          digest = JSON.parse(row.digest_json || "{}");
        } catch {}
        return {
          id: row.id,
          periodStart: row.period_start,
          periodEnd: row.period_end,
          noteCount: Number(row.note_count) || 0,
          sourceCount: Number(row.source_count) || 0,
          digest,
          createdAt: row.created_at,
        };
      });
  }

  return Object.freeze({
    assignNoteToFolder,
    createNoteFolder,
    createNoteDigest,
    createStandaloneNote,
    deleteNoteFolder,
    deleteStandaloneNote,
    getNoteLibrarySummary,
    getNoteOrganizationSettings,
    getStandaloneNote,
    listAllNotes,
    listNoteFolders,
    listNoteDigests,
    listPendingNoteOrganizations,
    listRecentNoteOrganizations,
    listReadingNotes,
    listStandaloneNotes,
    renameNoteFolder,
    saveNoteOrganizations,
    updateNoteOrganizationSettings,
    updateStandaloneNote,
  });
}
