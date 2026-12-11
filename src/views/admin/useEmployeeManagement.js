import { useState } from 'react';
import {
  createEmployeeAccount, deleteEmployee, describeEmployeeCreationError,
  updateEmployeePermissions, updateEmployeeRole,
} from '../../services/profilesService';

const EMPTY_NEW_EMPLOYEE = { name: '', username: '', password: '', role: 'staff' };

// يدير إدارة الموظفين بالكامل — إنشاء حساب، تغيير الرتبة، الصلاحيات
// المخصَّصة، والحذف. مستخرَج حرفياً من AdminView.jsx بلا أي تغيير في المنطق.
export function useEmployeeManagement({ showNotification }) {
  const [isCreateModalOpen, setCreateModalOpen] = useState(false);
  const [permModal, setPermModal] = useState(null);
  const [newEmp, setNewEmp] = useState(EMPTY_NEW_EMPLOYEE);

  const openCreateModal = () => setCreateModalOpen(true);
  const closeCreateModal = () => setCreateModalOpen(false);

  const openPermModal = (p) => setPermModal({ id: p.id, name: p.name, perms: p.customPermissions || [] });
  const closePermModal = () => setPermModal(null);

  const handleRoleChange = async (profileId, newRole) => {
    await updateEmployeeRole(profileId, newRole);
  };

  const handleSavePermissions = async () => {
    if (!permModal) return;
    await updateEmployeePermissions(permModal.id, permModal.perms);
    setPermModal(null);
    showNotification('تم تحديث صلاحيات الموظف بنجاح.');
  };

  const togglePerm = (tabId) => {
    setPermModal(prev => {
      const newPerms = prev.perms.includes(tabId) ? prev.perms.filter(t => t !== tabId) : [...prev.perms, tabId];
      return { ...prev, perms: newPerms };
    });
  };

  const handleDeleteEmployee = async (profileId) => {
    if (!window.confirm('هل أنت متأكد من حذف هذا الموظف نهائياً؟')) return;
    await deleteEmployee(profileId);
    showNotification('تم حذف الموظف بنجاح.');
  };

  const handleCreateEmployee = async (e) => {
    e.preventDefault();
    try {
      await createEmployeeAccount(newEmp);
      setCreateModalOpen(false);
      setNewEmp(EMPTY_NEW_EMPLOYEE);
      showNotification('✅ تم إنشاء حساب الموظف بنجاح.');
    } catch (err) {
      showNotification('❌ خطأ: ' + describeEmployeeCreationError(err));
    }
  };

  return {
    isCreateModalOpen, openCreateModal, closeCreateModal, newEmp, setNewEmp,
    permModal, openPermModal, closePermModal,
    handleRoleChange, handleSavePermissions, togglePerm, handleDeleteEmployee, handleCreateEmployee,
  };
}
