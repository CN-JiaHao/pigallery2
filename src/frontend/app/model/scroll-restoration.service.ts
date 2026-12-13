import {Injectable, inject} from '@angular/core';
import {NavigationEnd, NavigationStart, Router} from '@angular/router';

/**
 * Restores the scroll position of a page on browser back and forward (#1308).
 *
 * The browser can't do it: it scrolls right on popstate, but the gallery renders its photos later and only as many rows
 * as the screen needs, so the page is too short there and stays at the top. Its scroll also beat the lightbox, which
 * scrolls the grid to the last shown photo when back closes it (#1310).
 * This service remembers the position of each history entry, and the page that renders the content (the grid)
 * scrolls there once it rendered enough.
 * The page can render more than once until it shows the right content (e.g. it keeps showing the previous search
 * while the folder loads), so the target stays until the user scrolls, taps or types, or navigates again.
 * Only a change of the path is restored: the query params (e.g. the lightbox ?p=, sorting) keep the page where it is.
 * A page opened any other way (a link, a button) starts at its top.
 */
@Injectable({providedIn: 'root'})
export class ScrollRestorationService {
  private static readonly USER_INPUTS = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
  private router = inject(Router);
  // scroll position of each history entry, by the id of the navigation that created the entry
  private readonly positions = new Map<number, number>();
  // the same by path: a page that was open before is still restored when the history entry carries no id
  private readonly positionsByPath = new Map<string, number>();
  private lastId = 0;
  private lastPath: string | null = null;
  // the navigation that restores a position: its NavigationEnd must not scroll the page to the top
  private restoringId: number | null = null;
  private target: number | null = null;
  private scrollOffset: (() => number) | null = null;

  constructor() {
    history.scrollRestoration = 'manual';
    this.router.events.subscribe((e): void => {
      if (e instanceof NavigationStart) {
        const scrollY = window.scrollY + (this.scrollOffset?.() ?? 0);
        this.positions.set(this.lastId, scrollY);
        if (this.lastPath !== null) {
          this.positionsByPath.set(this.lastPath, scrollY);
        }
        this.clearTarget();
        const path = ScrollRestorationService.path(e.url);
        const restoredId = e.restoredState?.navigationId;
        // only a browser back or forward to another page restores a position
        const restored = e.navigationTrigger === 'popstate' && path !== this.lastPath
          ? ((restoredId !== undefined ? this.positions.get(restoredId) : undefined) ??
            this.positionsByPath.get(path))
          : undefined;
        if (restored !== undefined) {
          // the target is set here, not on NavigationEnd: the gallery shows a folder it has in its cache right away,
          // and that render is the one that can scroll there
          this.restoringId = e.id;
          this.setTarget(restored);
        } else {
          this.restoringId = null;
        }
      } else if (e instanceof NavigationEnd) {
        const path = ScrollRestorationService.path(e.urlAfterRedirects);
        const newPage = path !== this.lastPath;
        this.lastId = e.id;
        this.lastPath = path;
        if (newPage && this.restoringId !== e.id) {
          // its content may replace the previous one right away (e.g. a cached search): the page would keep its scroll position
          window.scrollTo({left: window.scrollX, top: 0, behavior: 'instant'});
        }
        this.restoringId = null;
      }
    });
  }

  private static path(url: string): string {
    return url.split(/[?#]/)[0];
  }

  /**
   * The scroll position to restore after a browser back or forward; null if there is nothing to restore.
   * It stays until the user scrolls, taps or types, or navigates again.
   */
  restoreTarget(): number | null {
    return this.target;
  }

  /**
   * The page holds only a window of a huge grid (see GridScrollWindow): the positions are saved in the whole grid,
   * the scroll position plus this offset of the window. The grid sets it while it is shown.
   */
  setScrollOffset(offset: () => number): void {
    this.scrollOffset = offset;
  }

  /** Clears the offset that setScrollOffset() set, if no other grid set its own since. */
  clearScrollOffset(offset: () => number): void {
    if (this.scrollOffset === offset) {
      this.scrollOffset = null;
    }
  }

  private setTarget(y: number): void {
    this.target = y;
    ScrollRestorationService.USER_INPUTS.forEach(type => window.addEventListener(type, this.clearTarget, {capture: true, passive: true}));
  }

  private clearTarget = (): void => {
    this.target = null;
    ScrollRestorationService.USER_INPUTS.forEach(type => window.removeEventListener(type, this.clearTarget, {capture: true}));
  };
}
