/** A folder of a folder tree as POST folder-trees takes it. */
export type FolderTreeEntry = { name: string; folders: FolderTreeEntry[] };

/** A folder read from the user's device, with its files and folders. */
export type LocalFolder = {
  name: string;
  files: File[];
  folders: LocalFolder[];
};

/** What a pick or a drop holds: loose files, and folders with their contents. */
export type LocalUpload = { files: File[]; folders: LocalFolder[] };

/**
 * True for a name the data room refuses and a device keeps out of sight,
 * such as .DS_Store or .git: a name starting with a dot. Such files and
 * folders are left out of a folder upload rather than failing it.
 */
function isHiddenName(name: string) {
  return name.startsWith(".");
}

/** The entries of a directory, all of them: browsers hand them out in batches. */
async function entriesOf(
  directory: FileSystemDirectoryEntry,
): Promise<FileSystemEntry[]> {
  const reader = directory.createReader();
  const all: FileSystemEntry[] = [];
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
      reader.readEntries(resolve, reject),
    );
    if (batch.length === 0) return all;
    all.push(...batch);
  }
}

/** A dropped directory, read in full, empty folders included. */
async function readFolder(
  entry: FileSystemDirectoryEntry,
): Promise<LocalFolder> {
  const folder: LocalFolder = { name: entry.name, files: [], folders: [] };
  for (const child of await entriesOf(entry)) {
    if (child.isDirectory) {
      folder.folders.push(await readFolder(child as FileSystemDirectoryEntry));
    } else if (child.isFile) {
      folder.files.push(
        await new Promise<File>((resolve, reject) =>
          (child as FileSystemFileEntry).file(resolve, reject),
        ),
      );
    }
  }
  return folder;
}

/**
 * The files and folders of a drop. The entries are taken at once, as the
 * drop's data is gone after the event; the folders are then read in full.
 */
export async function readDrop(transfer: DataTransfer): Promise<LocalUpload> {
  const taken = Array.from(transfer.items).flatMap((item) => {
    if (item.kind !== "file") return [];
    const entry = item.webkitGetAsEntry?.() ?? null;
    const file = entry?.isDirectory ? null : item.getAsFile();
    return [{ entry, file }];
  });
  const upload: LocalUpload = { files: [], folders: [] };
  for (const { entry, file } of taken) {
    if (entry?.isDirectory) {
      upload.folders.push(await readFolder(entry as FileSystemDirectoryEntry));
    } else if (file) {
      upload.files.push(file);
    }
  }
  return upload;
}

/**
 * The folders of a directory picked with the folder picker, from each
 * file's path in it (webkitRelativePath, "Deal/Legal/NDA.pdf"). Browsers
 * leave empty folders out of a pick.
 */
export function readPickedFolder(files: File[]): LocalUpload {
  const root: LocalFolder = { name: "", files: [], folders: [] };
  for (const file of files) {
    const parts = (file.webkitRelativePath || file.name).split("/");
    let at = root;
    for (const part of parts.slice(0, -1)) {
      let next = at.folders.find((folder) => folder.name === part);
      if (!next) {
        next = { name: part, files: [], folders: [] };
        at.folders.push(next);
      }
      at = next;
    }
    at.files.push(file);
  }
  return { files: root.files, folders: root.folders };
}

/** A folder upload without hidden files and folders, and how many were left out. */
export function withoutHidden(upload: LocalUpload): {
  upload: LocalUpload;
  skipped: number;
} {
  let skipped = 0;
  const files = (list: File[]) =>
    list.filter((file) => {
      const hidden = isHiddenName(file.name);
      if (hidden) skipped += 1;
      return !hidden;
    });
  const folders = (list: LocalFolder[]): LocalFolder[] =>
    list.flatMap((folder) => {
      if (isHiddenName(folder.name)) {
        skipped += 1;
        return [];
      }
      return [
        {
          name: folder.name,
          files: files(folder.files),
          folders: folders(folder.folders),
        },
      ];
    });
  return {
    upload: { files: files(upload.files), folders: folders(upload.folders) },
    skipped,
  };
}

/** The folders as the folder-trees route takes them, files left out. */
export function treeOf(folders: LocalFolder[]): FolderTreeEntry[] {
  return folders.map((folder) => ({
    name: folder.name,
    folders: treeOf(folder.folders),
  }));
}

/** How many folders, at every depth, and how deep the deepest goes. */
export function measure(folders: LocalFolder[], depth = 1) {
  let count = 0;
  let deepest = 0;
  for (const folder of folders) {
    const inner = measure(folder.folders, depth + 1);
    count += 1 + inner.count;
    deepest = Math.max(deepest, depth, inner.deepest);
  }
  return { count, deepest };
}
