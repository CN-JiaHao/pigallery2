import {Component, computed, inject, signal} from '@angular/core';
import {NgIconComponent} from '@ng-icons/core';
import {ContentWrapperUtils, PackedContentWrapperWithError} from '../../../../../common/entities/ContentWrapper';
import {SubDirectoryDTO} from '../../../../../common/entities/DirectoryDTO';
import {NetworkService} from '../../../model/network/network.service';
import {ContentLoaderService} from '../contentLoader.service';
import {GallerySelectionService} from '../selection.service';

interface Crumb {
  name: string;
  path: string;
}

/** the reasons the server answers with, in the words of the dialog */
const REASON_TEXTS: Record<string, string> = {
  'Already in this folder': '已经在目标文件夹里',
  'Can\'t move a folder into itself': '不能移动到它自己或它的子文件夹里',
  'Path is outside the image folder': '路径不在图片目录内',
  'Not a file or a folder': '不是文件或文件夹',
  'The target folder does not exist': '目标文件夹不存在'
};

function errorText(e: unknown): string {
  const message = (e as { message?: string } | null)?.message;
  return message || String(e);
}

/**
 * The "move to..." dialog of the selection mode: the picked folders and photos are moved into the folder
 * that is open in the dialog. It browses the folders of the gallery, so nothing has to be typed in, and it
 * works the same on a phone and on a desktop.
 */
@Component({
  selector: 'app-gallery-move-to',
  templateUrl: './move-to.gallery.component.html',
  styleUrl: './move-to.gallery.component.css',
  imports: [NgIconComponent]
})
export class GalleryMoveToComponent {
  private networkService = inject(NetworkService);
  private contentLoader = inject(ContentLoaderService);
  readonly selection = inject(GallerySelectionService);

  readonly opened = signal(false);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly directories = signal<SubDirectoryDTO[]>([]);
  /** the open folder, relative to the image folder ('' is its root) */
  readonly current = signal('');
  readonly crumbs = signal<Crumb[]>([]);

  /** the open folder can't be the target when it is a picked folder or inside one */
  readonly targetBlocked = computed((): boolean => {
    const current = this.current();
    return this.selection.items().some(item => item.kind === 'directory' &&
      (current === item.path || current.startsWith(item.path + '/')));
  });

  readonly targetLabel = computed((): string => this.current() === '' ? '图片（根目录）' : this.current());

  open(): void {
    this.opened.set(true);
    this.error.set(null);
    this.directories.set([]);
    this.current.set('');
    this.crumbs.set([]);
    this.load('').catch(console.error);
  }

  close(): void {
    this.opened.set(false);
  }

  /** Opens a folder of the gallery: its sub folders become the next targets. */
  async load(directory: string): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const packed = await this.networkService.getJson<PackedContentWrapperWithError>(
        '/gallery/content/' + encodeURIComponent(directory)
      );
      const content = packed ? ContentWrapperUtils.unpack(packed) : null;
      this.directories.set((content?.directory?.directories ?? [])
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN')));
      this.current.set(directory);
      this.crumbs.set(GalleryMoveToComponent.crumbsOf(directory));
    } catch (e) {
      this.error.set(errorText(e) || '文件夹读取失败');
      this.directories.set([]);
    } finally {
      this.loading.set(false);
    }
  }

  async moveHere(): Promise<void> {
    if (this.selection.count() === 0 || this.selection.busy() || this.targetBlocked()) {
      return;
    }
    this.error.set(null);
    try {
      const result = await this.selection.moveSelected(this.current());
      this.opened.set(false);
      await this.contentLoader.reloadCurrentContent();
      if (result.failed.length > 0) {
        window.alert(
          '有 ' + result.failed.length + ' 项没有移动：\n\n' +
          result.failed.slice(0, 5)
            .map(f => f.path + '：' + (REASON_TEXTS[f.reason] ?? f.reason))
            .join('\n')
        );
      }
    } catch (e) {
      this.error.set('移动失败：' + errorText(e));
    }
  }

  private static crumbsOf(directory: string): Crumb[] {
    const crumbs: Crumb[] = [];
    let current = '';
    for (const part of directory.split('/').filter(p => p !== '')) {
      current = current === '' ? part : current + '/' + part;
      crumbs.push({name: part, path: current});
    }
    return crumbs;
  }
}
