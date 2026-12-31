(function () {
  const page = document.querySelector("[data-friends-page]");
  if (!page) return;

  const repository = page.dataset.repository || "";
  const siteName = page.dataset.siteName || "本站";
  const panel = document.getElementById("friend-apply");
  const toggleButton = document.getElementById("friend-apply-toggle");
  const form = document.getElementById("friend-apply-form");
  const messageEl = document.getElementById("friend-form-message");
  const nameInput = document.getElementById("friend-name");
  const urlInput = document.getElementById("friend-url");
  const avatarInput = document.getElementById("friend-avatar");
  const descriptionInput = document.getElementById("friend-description");
  const confirmInput = document.getElementById("friend-confirm");
  const copyRequestButton = document.getElementById("friend-copy-btn");

  if (!panel || !toggleButton || !form || !messageEl) return;

  function setMessage(text, kind = "") {
    messageEl.textContent = text;
    messageEl.classList.toggle("is-error", kind === "error");
    messageEl.classList.toggle("is-success", kind === "success");
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // 继续尝试传统复制方式
    }

    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.top = "-9999px";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand("copy");
      document.body.removeChild(textarea);
      return copied;
    } catch {
      return false;
    }
  }

  function setPanelOpen(open) {
    panel.hidden = !open;
    toggleButton.setAttribute("aria-expanded", open ? "true" : "false");
    toggleButton.textContent = open ? "收起申请表" : "+ 申请友链";
    if (open) {
      panel.scrollIntoView({ behavior: "smooth", block: "start" });
      if (nameInput) nameInput.focus({ preventScroll: true });
    } else {
      setMessage("");
    }
  }

  toggleButton.addEventListener("click", () => setPanelOpen(panel.hidden));

  document.addEventListener("click", async (event) => {
    const button = event.target.closest(".copy-btn[data-copy-value]");
    if (!button) return;
    if (!button.dataset.label) button.dataset.label = button.textContent;
    const copied = await copyText(button.dataset.copyValue || "");
    button.textContent = copied ? "已复制" : "复制失败";
    button.classList.toggle("copied", copied);
    window.setTimeout(() => {
      button.textContent = button.dataset.label;
      button.classList.remove("copied");
    }, 1500);
  });

  function collectData() {
    return {
      name: nameInput ? nameInput.value.trim() : "",
      url: urlInput ? urlInput.value.trim() : "",
      avatar: avatarInput ? avatarInput.value.trim() : "",
      description: descriptionInput ? descriptionInput.value.trim() : "",
      confirmed: Boolean(confirmInput && confirmInput.checked)
    };
  }

  function isHttpUrl(value) {
    try {
      const parsed = new URL(value);
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      return false;
    }
  }

  function validate(data, requireConfirm) {
    if (!data.name) return { field: nameInput, message: "请先填写站点名称" };
    if (!data.url) return { field: urlInput, message: "请填写站点地址" };
    if (!isHttpUrl(data.url)) return { field: urlInput, message: "站点地址需要以 http:// 或 https:// 开头" };
    if (data.avatar && !isHttpUrl(data.avatar)) {
      return { field: avatarInput, message: "头像地址需要以 http:// 或 https:// 开头，或留空" };
    }
    if (!data.description) return { field: descriptionInput, message: "请先填写站点简介" };
    if (requireConfirm && !data.confirmed) {
      return { field: confirmInput, message: `请先确认已将「${siteName}」加入本站友链` };
    }
    return null;
  }

  function buildRequestText(data) {
    return [
      "## 友链申请",
      "",
      `- 站点名称：${data.name}`,
      `- 站点地址：${data.url}`,
      `- 头像地址：${data.avatar || "未填写"}`,
      `- 站点简介：${data.description}`,
      "",
      `我已将「${siteName}」加入本站友链。`
    ].join("\n");
  }

  if (copyRequestButton) {
    copyRequestButton.addEventListener("click", async () => {
      const data = collectData();
      const invalid = validate(data, false);
      if (invalid) {
        setMessage(invalid.message, "error");
        if (invalid.field) invalid.field.focus();
        return;
      }
      const copied = await copyText(buildRequestText(data));
      setMessage(copied ? "申请文本已复制。" : "复制失败，请手动选择文本复制。", copied ? "success" : "error");
    });
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!repository) {
      setMessage("尚未配置友链申请仓库，请先点击「仅复制申请文本」联系站长。", "error");
      return;
    }

    const data = collectData();
    const invalid = validate(data, true);
    if (invalid) {
      setMessage(invalid.message, "error");
      if (invalid.field) invalid.field.focus();
      return;
    }

    const title = `【友链申请】${data.name}`;
    const body = buildRequestText(data);
    const issueUrl = `https://github.com/${repository}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
    setMessage("已打开 GitHub 申请页面，请确认内容后提交。", "success");
    window.open(issueUrl, "_blank", "noopener,noreferrer");
  });
})();
