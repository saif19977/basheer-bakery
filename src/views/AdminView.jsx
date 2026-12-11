import { Lock, ShieldCheck, Trash2 } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { Table } from '../components/ui/Table';
import { PermissionsModal } from './admin/PermissionsModal';
import { CreateEmployeeModal } from './admin/CreateEmployeeModal';
import { ROLE_OPTIONS_FOR_EDIT } from '../constants/tabs';
import { useEmployeeManagement } from './admin/useEmployeeManagement';
import { formatDate } from '../utils/format';

export const AdminView = () => {
  const { profiles, user, showNotification } = useAppContext();
  const emp = useEmployeeManagement({ showNotification });

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div><h2 className="text-2xl font-bold text-gray-800">إدارة النظام والموظفين</h2></div>
        <button onClick={emp.openCreateModal} className="bg-slate-800 text-white px-4 py-2 rounded-lg flex items-center gap-2 shadow-sm w-full md:w-auto justify-center">
          <ShieldCheck size={20} /> إضافة موظف
        </button>
      </div>
      <Table headers={['الاسم', 'اسم المستخدم', 'الرتبة', 'تاريخ الانضمام', 'إدارة الحساب']}>
        {profiles.map(p => (
          <tr key={p.id} className="hover:bg-gray-50">
            <td className="p-4 font-semibold text-gray-800">{p.name} {p.uid === user.uid && <span className="text-xs bg-amber-100 text-amber-800 px-2 rounded ml-2">أنت</span>}</td>
            <td className="p-4 text-sm text-gray-600 font-mono bg-gray-100 rounded px-2">{p.username}</td>
            <td className="p-4">
              <select value={p.role} onChange={(e) => emp.handleRoleChange(p.id, e.target.value)} disabled={p.uid === user.uid} className="p-2 border rounded-lg text-sm bg-white">
                {ROLE_OPTIONS_FOR_EDIT.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
            </td>
            <td className="p-4 text-sm text-gray-500 whitespace-nowrap">{formatDate(p.createdAt)}</td>
            <td className="p-4 flex gap-2">
              <button onClick={() => emp.openPermModal(p)} disabled={p.role === 'admin'} className="text-xs bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 px-3 py-1.5 rounded-lg flex items-center gap-1 disabled:opacity-50"><Lock size={14} /> الصلاحيات</button>
              <button onClick={() => emp.handleDeleteEmployee(p.id)} disabled={p.uid === user.uid} className="text-xs bg-red-50 text-red-700 hover:bg-red-100 border border-red-200 px-3 py-1.5 rounded-lg flex items-center gap-1 disabled:opacity-50"><Trash2 size={14} /> حذف</button>
            </td>
          </tr>
        ))}
      </Table>

      <PermissionsModal permModal={emp.permModal} onTogglePerm={emp.togglePerm} onSave={emp.handleSavePermissions} onClose={emp.closePermModal} />

      <CreateEmployeeModal isOpen={emp.isCreateModalOpen} onClose={emp.closeCreateModal} newEmp={emp.newEmp} setNewEmp={emp.setNewEmp} onSubmit={emp.handleCreateEmployee} />
    </div>
  );
};
