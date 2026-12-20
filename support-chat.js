/* Jai-Oon support conversation client.
 * Firestore Rules, not this client code, enforce all case/message permissions.
 */
(function () {
  'use strict';

  function el(id) { return document.getElementById(id); }
  function safeText(value) { return String(value == null ? '' : value); }

  async function loadSupportThread(caseId, targetId) {
    const target = el(targetId);
    if (!target) return;
    target.replaceChildren();
    const loading = document.createElement('p');
    loading.className = 'section-desc';
    loading.textContent = 'กำลังโหลดข้อความ…';
    target.appendChild(loading);
    try {
      const snap = await firestore.collection('supportCases').doc(caseId)
        .collection('messages').orderBy('createdAt', 'asc').limit(100).get();
      target.replaceChildren();
      if (snap.empty) {
        const empty = document.createElement('p');
        empty.className = 'section-desc';
        empty.textContent = 'ยังไม่มีข้อความเพิ่มเติมในเคสนี้';
        target.appendChild(empty);
        return;
      }
      snap.docs.forEach(function (doc) {
        const data = doc.data() || {};
        const isTeam = data.senderRole === 'team';
        const article = document.createElement('article');
        article.className = 'support-thread-message ' + (isTeam ? 'team' : 'member');
        const meta = document.createElement('div');
        meta.className = 'support-thread-meta';
        const who = document.createElement('strong');
        who.textContent = isTeam ? 'ทีมดูแลใจอุ่น' : 'คุณ';
        const time = document.createElement('time');
        time.textContent = typeof formatCareDate === 'function' ? formatCareDate(data.createdAt) : '';
        meta.append(who, time);
        const body = document.createElement('p');
        body.textContent = safeText(data.message);
        article.append(meta, body);
        target.appendChild(article);
      });
      target.scrollTop = target.scrollHeight;
    } catch (error) {
      console.error('Load support conversation:', error && error.code || 'read_failed');
      target.replaceChildren();
      const failed = document.createElement('p');
      failed.className = 'section-desc';
      failed.textContent = 'ยังโหลดประวัติข้อความไม่ได้ กรุณาลองใหม่';
      target.appendChild(failed);
    }
  }

  window.loadSupportThread = loadSupportThread;

  window.renderMySupportCases = async function () {
    const box = el('mySupportCases');
    const loginNotice = el('supportLoginNotice');
    if (!box) return;
    if (loginNotice) loginNotice.style.display = currentUser && currentUser.uid ? 'none' : 'block';
    if (!currentUser || !currentUser.uid || !firestore) {
      box.textContent = 'เข้าสู่ระบบเพื่อส่งและติดตามคำขอของคุณ';
      return;
    }
    box.textContent = 'กำลังโหลดคำขอของคุณ…';
    try {
      const snap = await firestore.collection('supportCases').where('ownerUid', '==', currentUser.uid)
        .orderBy('createdAt', 'desc').limit(30).get();
      box.replaceChildren();
      if (snap.empty) {
        const empty = document.createElement('p');
        empty.className = 'section-desc';
        empty.textContent = 'ยังไม่มีคำขอที่ส่งไว้';
        box.appendChild(empty);
        return;
      }
      snap.docs.forEach(function (doc) {
        const data = doc.data() || {};
        const item = document.createElement('div');
        item.className = 'support-case-item';
        const details = document.createElement('div');
        const number = document.createElement('strong');
        number.textContent = safeText(data.caseNumber || doc.id);
        const summary = document.createElement('div');
        summary.textContent = safeText(data.summary || data.category || 'คำขอช่วยเหลือ');
        const meta = document.createElement('small');
        meta.className = 'support-case-meta';
        meta.textContent = (typeof formatCareDate === 'function' ? formatCareDate(data.createdAt) : '') +
          ' · ' + safeText(data.category || '');
        details.append(number, summary, meta);
        const status = document.createElement('span');
        status.className = 'case-status ' + safeText(data.status || 'new');
        status.textContent = typeof statusLabel === 'function' ? statusLabel(data.status) : 'รับเรื่องแล้ว';
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-soft btn-sm';
        button.textContent = 'เปิดการพูดคุย';
        button.addEventListener('click', function () { window.openMemberSupportCase(doc.id); });
        item.append(details, status, button);
        box.appendChild(item);
      });
    } catch (error) {
      console.error('Load own support cases:', error && error.code || 'read_failed');
      box.textContent = 'โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่';
    }
  };

  window.openMemberSupportCase = async function (caseId) {
    if (!firebaseAuth || !firebaseAuth.currentUser || !firestore) {
      showToast('กรุณาเข้าสู่ระบบก่อน');
      return;
    }
    try {
      const snap = await firestore.collection('supportCases').doc(caseId).get();
      if (!snap.exists || snap.data().ownerUid !== firebaseAuth.currentUser.uid) {
        showToast('ไม่พบคำขอนี้ในบัญชีของคุณ');
        return;
      }
      const data = snap.data();
      window.activeMemberSupportCaseId = caseId;
      el('memberSupportCaseTitle').textContent = 'คำขอ ' + safeText(data.caseNumber || caseId);
      el('memberSupportCaseStatus').textContent = 'สถานะ: ' +
        (typeof statusLabel === 'function' ? statusLabel(data.status) : 'รับเรื่องแล้ว') +
        ' · ' + safeText(data.summary || data.category || '');
      const replyInput = el('memberSupportReply');
      const replyButton = document.querySelector('#memberSupportCaseModal button[onclick="sendMemberSupportReply()"]');
      const isClosed = data.status === 'closed';
      replyInput.value = '';
      replyInput.disabled = isClosed;
      replyInput.placeholder = isClosed ? 'เคสนี้ปิดแล้ว หากต้องการความช่วยเหลือเพิ่มเติมให้ส่งคำขอใหม่' : 'พิมพ์ข้อความที่ต้องการแจ้งทีมดูแล';
      if (replyButton) {
        replyButton.disabled = isClosed;
        replyButton.textContent = isClosed ? 'เคสนี้ปิดแล้ว' : 'ส่งข้อความ';
      }
      openModal('memberSupportCaseModal');
      await loadSupportThread(caseId, 'memberSupportThread');
    } catch (error) {
      console.error('Open member case:', error && error.code || 'read_failed');
      showToast('เปิดคำขอไม่สำเร็จ กรุณาลองอีกครั้ง');
    }
  };

  window.sendMemberSupportReply = async function () {
    const caseId = window.activeMemberSupportCaseId;
    const input = el('memberSupportReply');
    if (input && input.disabled) return showToast('เคสนี้ปิดแล้ว ไม่สามารถส่งข้อความเพิ่มเติมได้');
    const message = safeText(input && input.value).trim();
    if (!caseId || !firebaseAuth || !firebaseAuth.currentUser || !message) {
      showToast('กรุณาพิมพ์ข้อความก่อนส่ง');
      return;
    }
    if (message.length > 1500) {
      showToast('ข้อความยาวเกินไป');
      return;
    }
    const button = document.querySelector('#memberSupportCaseModal button[onclick="sendMemberSupportReply()"]');
    if (button) { button.disabled = true; button.textContent = 'กำลังส่ง…'; }
    try {
      await firestore.collection('supportCases').doc(caseId).collection('messages').add({
        senderUid: firebaseAuth.currentUser.uid,
        senderRole: 'member',
        message: message,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      input.value = '';
      await loadSupportThread(caseId, 'memberSupportThread');
      showToast('ส่งข้อความถึงทีมดูแลแล้ว');
    } catch (error) {
      console.error('Member support reply:', error && error.code || 'write_failed');
      showToast('ส่งข้อความไม่สำเร็จ กรุณาตรวจการเชื่อมต่อและลองใหม่');
    } finally {
      if (button) { button.disabled = false; button.textContent = 'ส่งข้อความ'; }
    }
  };

  window.syncAdminReplyAvailability = function () {
    const closed = el('adminCaseStatusSelect')?.value === 'closed';
    const input = el('adminCaseReply');
    const button = document.querySelector('#adminCaseModal button[onclick="sendAdminCaseReply()"]');
    if (input) {
      input.disabled = closed;
      input.placeholder = closed ? 'เคสนี้ปิดแล้ว เปลี่ยนสถานะก่อนจึงจะตอบกลับได้' : 'พิมพ์ข้อความตอบกลับที่เหมาะสม';
    }
    if (button) {
      button.disabled = closed;
      button.textContent = closed ? 'เคสนี้ปิดแล้ว' : 'ส่งคำตอบถึงสมาชิก';
    }
  };

  window.sendAdminCaseReply = async function () {
    const caseId = window.activeAdminCaseId;
    const input = el('adminCaseReply');
    if (el('adminCaseStatusSelect')?.value === 'closed') return showToast('เปลี่ยนสถานะเคสก่อนจึงจะตอบกลับได้');
    const message = safeText(input && input.value).trim();
    if (!caseId || !message) {
      showToast('กรุณาพิมพ์ข้อความตอบกลับก่อน');
      return;
    }
    if (message.length > 1500) {
      showToast('ข้อความยาวเกินไป');
      return;
    }
    const button = document.querySelector('#adminCaseModal button[onclick="sendAdminCaseReply()"]');
    if (button) { button.disabled = true; button.textContent = 'กำลังส่ง…'; }
    try {
      await requireAdminClaim();
      const caseSnap = await firestore.collection('supportCases').doc(caseId).get();
      if (!caseSnap.exists || caseSnap.data().shareWithCareTeam !== true) {
        throw new Error('เคสนี้ไม่ได้รับอนุญาตให้ทีมเข้าถึง');
      }
      await firestore.collection('supportCases').doc(caseId).collection('messages').add({
        senderUid: firebaseAuth.currentUser.uid,
        senderRole: 'team',
        message: message,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      input.value = '';
      await loadSupportThread(caseId, 'adminCaseThread');
      showToast('ส่งคำตอบถึงสมาชิกแล้ว');
    } catch (error) {
      console.error('Admin support reply:', error && error.code || 'write_failed');
      showToast(error && error.message || 'ส่งคำตอบไม่สำเร็จ');
    } finally {
      if (button) { button.disabled = false; button.textContent = 'ส่งคำตอบถึงสมาชิก'; }
    }
  };

  const originalOpenAdminCase = window.openAdminCase;
  if (typeof originalOpenAdminCase === 'function') {
    window.openAdminCase = async function (caseId) {
      window.activeAdminCaseId = null;
      await originalOpenAdminCase.call(window, caseId);
      if (window.activeAdminCaseId === caseId) {
        const reply = el('adminCaseReply');
        if (reply) reply.value = '';
        window.syncAdminReplyAvailability();
        await loadSupportThread(window.activeAdminCaseId, 'adminCaseThread');
      }
    };
  }
})();