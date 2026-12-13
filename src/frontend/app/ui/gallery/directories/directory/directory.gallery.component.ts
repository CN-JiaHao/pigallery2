import { Component, OnDestroy, OnInit, computed, inject, input } from '@angular/core';
import {SubDirectoryDTO} from '../../../../../../common/entities/DirectoryDTO';
import {RouterLink} from '@angular/router';
import {Utils} from '../../../../../../common/Utils';
import {Media} from '../../Media';
import {Thumbnail, ThumbnailManagerService,} from '../../thumbnailManager.service';
import {QueryService} from '../../../../model/query.service';
import {CoverPhotoDTO} from '../../../../../../common/entities/PhotoDTO';
import { IconComponent } from '../../../../icon.component';
import {CssUrlPipe} from '../../../../pipes/CssUrlPipe';
import {NgIconComponent} from '@ng-icons/core';
import {AuthenticationService} from '../../../../model/network/authentication.service';
import {GallerySelectionService, ISelectionItem} from '../../selection.service';

@Component({
  selector: 'app-gallery-directory',
  templateUrl: './directory.gallery.component.html',
  styleUrl: './directory.gallery.component.css',
  imports: [
    RouterLink,
    IconComponent,
    CssUrlPipe,
    NgIconComponent
  ]
})
export class GalleryDirectoryComponent implements OnInit, OnDestroy {
  private thumbnailService = inject(ThumbnailManagerService);
  private authService = inject(AuthenticationService);
  queryService = inject(QueryService);
  selection = inject(GallerySelectionService);

  readonly directory = input.required<SubDirectoryDTO>();
  readonly size = input.required<number>();

  thumbnail: Thumbnail | null = null;
  // a long press (or a right click) already picked this tile: the click that follows must not open it
  private longPressed = false;
  private cancelLongPress: (() => void) | null = null;

  public get SamplePhoto(): CoverPhotoDTO | undefined {
    return this.directory().cache?.cover ?? undefined;
  }

  public readonly directoryPath = computed((): string => Utils.concatUrls(this.directory().path, this.directory().name));

  /** The path the server expects: relative to the image folder, without a leading slash. */
  public readonly selectionItem = computed((): ISelectionItem => ({
    kind: 'directory',
    // the server reads a relative path: no leading and no trailing separator
    path: this.directoryPath().replace(/^\/+|\/+$/g, '')
  }));

  public readonly isSelected = computed((): boolean =>
    this.selection.isSelected('directory', this.selectionItem().path));

  /** Only an admin may delete: the gestures stay inert for everybody else. */
  public readonly canSelect = computed((): boolean => this.authService.isAdmin());

  ngOnDestroy(): void {
    this.cancelLongPress?.();
    if (this.thumbnail != null) {
      this.thumbnail.destroy();
    }
  }

  ngOnInit(): void {
    const cover = this.SamplePhoto;
    if (cover) {
      this.thumbnail = this.thumbnailService.getThumbnail(
        new Media(cover, this.size(), this.size())
      );
    }
  }

  /** A mouse: the right button picks the folder, like a long press on a phone. */
  onContextMenu(event: Event): void {
    if (!this.canSelect()) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.longPressed = true;
    this.selection.pick(this.selectionItem());
  }

  onPointerDown(event: PointerEvent): void {
    // the right button is handled by onContextMenu()
    if (event.button !== 0 || !this.canSelect()) {
      return;
    }
    this.longPressed = false;
    this.cancelLongPress = GallerySelectionService.startLongPress((): void => {
      this.longPressed = true;
      this.selection.pick(this.selectionItem());
    });
  }

  onPointerUp(): void {
    this.cancelLongPress?.();
    this.cancelLongPress = null;
  }

  /** In the selection mode a click picks the folder instead of opening it. */
  onTileClick(event: Event): void {
    if (this.longPressed) {
      this.longPressed = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (!this.selection.active()) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.selection.toggle(this.selectionItem());
  }
}
