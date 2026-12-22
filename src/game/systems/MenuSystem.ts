import creditsModule from "virtual:credits";

/**
 * Pause menu and the model credits panel.
 *
 * Every asset that ships is credited here, because the register records who made it and under what
 * licence. Most of the build is CC0, which asks for nothing, and the six creature models are the
 * project's own work; a licence that does require attribution would be a condition of shipping it,
 * not a courtesy, which is why the panel is generated from the register rather than typed by hand.
 * The list comes from public/models/licences/*.csv at build time (vite.config.ts) and is grouped by
 * source; each row is the credit line in the exact form the register writes it. A model the project
 * rejected is listed with its reason, so the panel can answer "why is this not in the game" without
 * the model being in the build.
 */
const { credits, notUsed } = creditsModule;

export class MenuSystem {
  private readonly pauseButton = document.querySelector<HTMLButtonElement>("#pause-action");
  private readonly pauseMenu = document.querySelector<HTMLElement>("#pause-menu");
  private readonly resumeButton = document.querySelector<HTMLButtonElement>("#pause-resume");
  private readonly pauseCredits = document.querySelector<HTMLButtonElement>("#pause-credits");
  private readonly pauseSettings = document.querySelector<HTMLButtonElement>("#pause-settings");
  private readonly titleCredits = document.querySelector<HTMLButtonElement>("#title-credits");
  private readonly creditsPanel = document.querySelector<HTMLElement>("#credits-panel");
  private readonly creditsList = document.querySelector<HTMLElement>("#credits-list");
  private readonly creditsClose = document.querySelector<HTMLButtonElement>("#credits-close");
  private readonly settingsButton = document.querySelector<HTMLButtonElement>("#settings-action");
  private paused = false;

  private readonly handlePauseClick = (): void => { this.setPaused(true); };
  private readonly handleResumeClick = (): void => { this.setPaused(false); };
  private readonly handleCreditsClick = (): void => { this.openCredits(); };
  private readonly handleCreditsClose = (): void => { this.closeCredits(); };
  private readonly handleSettingsClick = (): void => { this.closeCredits(); this.settingsButton?.click(); };
  private readonly handleKey = (event: KeyboardEvent): void => {
    if (event.key !== "Escape") return;
    if (this.creditsPanel && !this.creditsPanel.hidden) {
      this.closeCredits();
      return;
    }
    // While the pointer is locked Escape belongs to the browser: it releases the mouse
    // first, and the next Escape opens this menu.
    if (document.pointerLockElement) return;
    this.setPaused(!this.paused);
  };

  constructor(private readonly onPauseChange: (paused: boolean) => void) {
    this.renderCredits();
    this.pauseButton?.addEventListener("click", this.handlePauseClick);
    this.resumeButton?.addEventListener("click", this.handleResumeClick);
    this.pauseCredits?.addEventListener("click", this.handleCreditsClick);
    this.pauseSettings?.addEventListener("click", this.handleSettingsClick);
    this.titleCredits?.addEventListener("click", this.handleCreditsClick);
    this.creditsClose?.addEventListener("click", this.handleCreditsClose);
    window.addEventListener("keydown", this.handleKey);
  }

  get isPaused(): boolean { return this.paused; }

  destroy(): void {
    this.pauseButton?.removeEventListener("click", this.handlePauseClick);
    this.resumeButton?.removeEventListener("click", this.handleResumeClick);
    this.pauseCredits?.removeEventListener("click", this.handleCreditsClick);
    this.pauseSettings?.removeEventListener("click", this.handleSettingsClick);
    this.titleCredits?.removeEventListener("click", this.handleCreditsClick);
    this.creditsClose?.removeEventListener("click", this.handleCreditsClose);
    window.removeEventListener("keydown", this.handleKey);
    if (this.pauseMenu) this.pauseMenu.hidden = true;
    if (this.creditsPanel) this.creditsPanel.hidden = true;
  }

  private setPaused(paused: boolean): void {
    this.paused = paused;
    if (this.pauseMenu) this.pauseMenu.hidden = !paused;
    this.pauseButton?.setAttribute("aria-expanded", String(paused));
    if (paused) {
      this.closeCredits();
      if (document.pointerLockElement) document.exitPointerLock();
    }
    this.onPauseChange(paused);
  }

  private openCredits(): void {
    if (this.creditsPanel) this.creditsPanel.hidden = false;
    this.creditsClose?.focus();
  }

  private closeCredits(): void {
    if (this.creditsPanel) this.creditsPanel.hidden = true;
  }

  private renderCredits(): void {
    if (!this.creditsList) return;
    this.creditsList.replaceChildren();

    const groups = new Map<string, typeof credits>();
    for (const credit of credits) {
      const list = groups.get(credit.group) ?? [];
      list.push(credit);
      groups.set(credit.group, list);
    }

    for (const [group, items] of groups) {
      // The note states what the licence actually asks for. Project-owned models are ours, so
      // they carry no obligation and must not be described as if they did.
      const required = items.filter((credit) => !credit.noCreditRequired && !credit.projectOwned).length;
      const note = required === 0
        ? (items.every((credit) => credit.projectOwned)
          ? `${items.length} مجسمات · من صنع المشروع`
          : `${items.length} مجسمات · مش شرط ذكر`)
        : `${items.length} مجسمات · الترخيص بيطلب ذكر صاحبهم`;
      this.creditsList.append(this.sectionHeading(group, note));
      for (const credit of items) this.creditsList.append(this.creditRow(credit));
    }

    if (notUsed.length > 0) {
      // One line at the bottom, with the reasons behind it. A model that was reviewed and
      // not used is not in the game, so it must not be credited — only explained.
      const footnote = document.createElement("li");
      footnote.className = "credit-footnote";
      const details = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = `${notUsed.length} مجسمات اتراجعت ومش في اللعبة — الأسباب في سجل التراخيص، ودي هي:`;
      details.append(summary);
      const list = document.createElement("ul");
      list.className = "credit-dropped";
      for (const item of notUsed) {
        const entry = document.createElement("li");
        entry.dir = "ltr";
        entry.className = "credit-dropped-item";
        entry.textContent = `${item.model} — ${item.reason}`;
        list.append(entry);
      }
      details.append(list);
      footnote.append(details);
      this.creditsList.append(footnote);
    }
  }

  private sectionHeading(title: string, note: string): HTMLElement {
    const heading = document.createElement("li");
    heading.className = "credit-group";
    const name = document.createElement("span");
    name.className = "credit-group-name";
    name.textContent = title;
    const detail = document.createElement("span");
    detail.className = "credit-group-note";
    detail.textContent = note;
    heading.append(name, detail);
    return heading;
  }

  private creditRow(credit: (typeof credits)[number]): HTMLElement {
    const row = document.createElement("li");
    row.className = "credit-row";
    // The credit line is Latin and must read left to right even inside an RTL page.
    row.dir = "ltr";
    // Screen readers get the whole credit as one sentence, in the register's own wording.
    row.setAttribute("aria-label", credit.line);

    const line = document.createElement("p");
    line.className = "credit-line";
    line.append(document.createTextNode(`"${credit.title}"`));
    if (credit.author) line.append(document.createTextNode(` by ${credit.author}`));
    line.append(document.createTextNode(" - "));

    if (/^https?:\/\//i.test(credit.licenceUrl)) {
      const licence = document.createElement("a");
      licence.className = "credit-licence";
      licence.href = credit.licenceUrl;
      licence.target = "_blank";
      licence.rel = "noopener noreferrer";
      licence.textContent = credit.licence;
      line.append(licence);
    } else {
      line.append(document.createTextNode(credit.licence));
    }
    line.append(document.createTextNode(" - "));

    if (/^https?:\/\//i.test(credit.sourceUrl)) {
      const source = document.createElement("a");
      source.className = "credit-source";
      source.href = credit.sourceUrl;
      source.target = "_blank";
      source.rel = "noopener noreferrer";
      source.textContent = credit.sourceUrl.replace(/^https?:\/\//i, "");
      line.append(source);
    } else {
      line.append(document.createTextNode(credit.sourceUrl));
    }

    row.append(line);
    if (credit.placeholder) {
      const note = document.createElement("span");
      note.className = "credit-reason";
      note.textContent = "بديل مؤقت — الشكل النهائي لسه جاي.";
      row.append(note);
    }
    if (credit.noCreditRequired) {
      const note = document.createElement("span");
      note.className = "credit-reason";
      note.textContent = "مش شرط ذكر — الترخيص مش بيطلبها.";
      row.append(note);
    }
    return row;
  }
}
