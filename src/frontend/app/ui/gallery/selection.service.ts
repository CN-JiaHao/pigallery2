import {computed, Injectable, signal} from '@angular/core';
import {Utils} from '../../../../common/Utils';
import {Config} from '../../../../common/config/public/Config';

export type SelectionKind = 'directory' | 'media';

export interface ISelectionItem {
  /** a folder of the gallery or a single media file */
  kind: SelectionKind;
  /** relative to the image folder, e.g. 'COS Photo/2024/IMG_0001.jpg' */
  path: string;
}

interface ISelectionResult {
  moved: { path: string, to: string }[];
  failed: { path: string, reason: string }[];
}

/** How long a press has to last to count as a long press (a phone has no right click). */
const LONG_PRESS_MS = 480;

/**
 * The selection mode of the gallery: a long press (phone) or a right click (mouse) on a folder or a photo
 * starts it, then a click on the tiles picks them. The picked ones can be moved to the recycle bin.
 */
@Injectable({providedIn: 'root'})
export class GallerySelectionService {
  /** true while the tiles are picked instead of opened */
  readonly active = signal(false);
  private readonly picked = signal<ReadonlyMap<string, ISelectionItem>>(new Map());
  readonly busy = signal(false);
  readonly count = computed((): number => this.picked().size);
  readonly items = computed((): ISelectionItem[] => [...this.picked().values()]);

  private static key(kind: SelectionKind, path: string): string {
    return kind + ':' + path;
  }

  /**
   * The delay after which a press counts as a long press.
   * Returns a handle that cancels it: the tile calls it on release, scroll or cancel.
   */
  static startLongPress(onLongPress: () => void): () => void {
    const timer = window.setTimeout(onLongPress, LONG_PRESS_MS);
    return () => window.clearTimeout(timer);
  }

  isSelected(kind: SelectionKind, path: string): boolean {
    return this.picked().has(GallerySelectionService.key(kind, path));
  }

  /** A long press or a right click: picks the tile and enters the selection mode. */
  pick(item: ISelectionItem): void {
    this.active.set(true);
    this.picked.update(picked => new Map(picked).set(GallerySelectionService.key(item.kind, item.path), item));
  }

  /** A click while the selection mode is on. */
  toggle(item: ISelectionItem): void {
    this.picked.update(picked => {
      const next = new Map(picked);
      const key = GallerySelectionService.key(item.kind, item.path);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.set(key, item);
      }
      return next;
    });
    if (this.picked().size === 0) {
      this.active.set(false);
    }
  }

  stop(): void {
    this.active.set(false);
    this.picked.set(new Map());
    this.busy.set(false);
  }

  /**
   * Moves the picked folders and media to the recycle bin of the server.
   * Nothing is deleted for real: the server renames them into its bin folder.
   */
  async deleteSelected(): Promise<ISelectionResult> {
    const items = this.items();
    if (items.length === 0) {
      return {moved: [], failed: []};
    }
    return this.postSelection('/gallery/bulk-delete', {items: items.map(i => ({path: i.path}))});
  }

  /**
   * Moves the picked folders and media into another folder of the gallery. It is a cut, not a copy:
   * the server renames them, so their old paths disappear.
   * A picked folder that is inside another picked folder is left out: the parent takes it along.
   */
  async moveSelected(targetDir: string): Promise<ISelectionResult> {
    const items = GallerySelectionService.topLevelItems(this.items());
    if (items.length === 0) {
      return {moved: [], failed: []};
    }
    return this.postSelection('/gallery/bulk-move', {
      items: items.map(i => ({path: i.path})),
      targetDir
    });
  }

  /** The picked items, without the ones that a picked folder already contains. */
  private static topLevelItems(items: ISelectionItem[]): ISelectionItem[] {
    const folders = items.filter(i => i.kind === 'directory').map(i => i.path);
    return items.filter(i => !folders.some(f => f !== i.path && i.path.startsWith(f + '/')));
  }

  /** Posts the picked items and leaves the selection mode when the server answered. */
  private async postSelection(url: string, body: unknown): Promise<ISelectionResult> {
    this.busy.set(true);
    try {
      const response = await fetch(
        Utils.concatUrls(Config.Server.apiPath, url),
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify(body)
        });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }
      // the app always answers with a Message: {error, result}
      const message = await response.json() as { error?: unknown, result?: ISelectionResult };
      if (message.error) {
        throw new Error(typeof message.error === 'string' ? message.error : JSON.stringify(message.error));
      }
      const result = message.result ?? {moved: [], failed: []};
      this.stop();
      return result;
    } finally {
      this.busy.set(false);
    }
  }
}
