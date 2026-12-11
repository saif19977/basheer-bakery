import { useState } from 'react';
import { useAppContext } from '../context/AppContext';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { InventoryTab } from './store/InventoryTab';
import { LogsTab } from './store/LogsTab';
import { RecipesTab } from './store/RecipesTab';
import { InventoryFormModal } from './store/InventoryFormModal';
import { PurchaseInvoiceModal } from './store/PurchaseInvoiceModal';
import { RecipeFormModal } from './store/RecipeFormModal';
import { useSubmitLock } from '../hooks/useSubmitLock';
import { useInventoryLogs } from '../hooks/useInventoryLogs';
import { usePurchaseInvoiceForm } from './store/usePurchaseInvoiceForm';
import { useInventoryManagement } from './store/useInventoryManagement';
import { useRecipeManagement } from './store/useRecipeManagement';

const SUB_TABS = [
  { id: 'inventory', label: 'الأرصدة والتسعير' },
  { id: 'logs', label: 'مستندات الإدخال' },
  { id: 'recipes', label: 'معادلات التصنيع (BOM)' },
];

export const StoreView = () => {
  const { inventory, recipes, user, showNotification, dynamicCategories } = useAppContext();

  const [subTab, setSubTab] = useState('inventory');
  const inventoryLogs = useInventoryLogs(subTab === 'logs');

  // قفل مشترك عمداً بين تعديل/حذف مادة وحفظ/حذف معادلة — نفس السلوك الأصلي
  // (لا يمكن تنفيذ الاثنين في آنٍ واحد)، بعكس فاتورة الشراء أدناه التي تملك
  // قفلها المستقل.
  const submitLock = useSubmitLock();
  const inventoryManagement = useInventoryManagement({ showNotification, submitLock });
  const recipeManagement = useRecipeManagement({ inventory, recipes, showNotification, submitLock });

  // قفل منفصل عن submitLock الخاص بتعديل/حذف مادة أو معادلة — فاتورة الشراء
  // نافذة مستقلة تماماً ولا ينبغي أن تتشارك حالة "جارٍ الحفظ" مع الأخرى.
  const purchaseSubmitLock = useSubmitLock();
  const purchaseInvoiceForm = usePurchaseInvoiceForm({ inventory, showNotification, submitLock: purchaseSubmitLock });

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <h2 className="text-2xl font-bold text-gray-800">المستودع والإدارة الفنية</h2>
        <div className="flex gap-2">
          {SUB_TABS.map(t => (
            <button key={t.id} onClick={() => setSubTab(t.id)} className={`px-4 py-2 rounded-lg text-sm font-bold transition-colors ${subTab === t.id ? 'bg-amber-600 text-white' : 'bg-gray-200 text-gray-700'}`}>{t.label}</button>
          ))}
        </div>
      </div>

      {subTab === 'inventory' && (
        <InventoryTab inventory={inventory} user={user} onOpenNew={purchaseInvoiceForm.openModal} onEdit={inventoryManagement.openEditModal} onDelete={inventoryManagement.setDeleteInvModal} onAdjustQty={inventoryManagement.adjustQty} />
      )}

      {subTab === 'logs' && (
        <LogsTab
          inventoryLogs={inventoryLogs.logs} isLoading={inventoryLogs.isLoading}
          isLoadingMore={inventoryLogs.isLoadingMore} hasMore={inventoryLogs.hasMore}
          onLoadMore={inventoryLogs.loadMore} onRefresh={inventoryLogs.refresh}
        />
      )}

      {subTab === 'recipes' && (
        <RecipesTab recipes={recipes} inventory={inventory} user={user} onOpenNew={recipeManagement.openNewModal} onEdit={recipeManagement.openEditModal} onDelete={recipeManagement.setDeleteModal} />
      )}

      <InventoryFormModal
        isOpen={inventoryManagement.isModalOpen} onClose={inventoryManagement.closeModal}
        editingInvId={inventoryManagement.editingInvId} form={inventoryManagement.form} setForm={inventoryManagement.setForm}
        isProcessing={submitLock.isProcessing} onSubmit={inventoryManagement.handleSubmit}
      />

      <PurchaseInvoiceModal
        isOpen={purchaseInvoiceForm.isModalOpen} onClose={purchaseInvoiceForm.closeModal}
        inventory={inventory} form={purchaseInvoiceForm.form} grandTotal={purchaseInvoiceForm.grandTotal}
        isProcessing={purchaseInvoiceForm.isProcessing}
        onFieldChange={purchaseInvoiceForm.handleFieldChange} onItemChange={purchaseInvoiceForm.handleItemChange}
        onAddItem={purchaseInvoiceForm.addItem} onRemoveItem={purchaseInvoiceForm.removeItem}
        onSubmit={purchaseInvoiceForm.handleSubmit}
      />

      <ConfirmModal
        isOpen={!!inventoryManagement.deleteInvModal} onClose={() => inventoryManagement.setDeleteInvModal(null)} title="تأكيد الحذف"
        message="هل أنت متأكد من حذف هذه المادة نهائياً من المستودع؟"
        confirmLabel="نعم، احذف" processingLabel="جاري الحذف..."
        isProcessing={submitLock.isProcessing} onConfirm={inventoryManagement.confirmDelete}
      />

      <RecipeFormModal
        isOpen={recipeManagement.isModalOpen} onClose={recipeManagement.closeModal}
        recipeForm={recipeManagement.form} setRecipeForm={recipeManagement.setForm} dynamicCategories={dynamicCategories} inventory={inventory}
        selectedMat={recipeManagement.selectedMat} setSelectedMat={recipeManagement.setSelectedMat} selectedMatQty={recipeManagement.selectedMatQty} setSelectedMatQty={recipeManagement.setSelectedMatQty}
        isProcessing={submitLock.isProcessing} onAddMaterial={recipeManagement.addMaterial} onSubmit={recipeManagement.handleSubmit}
      />

      <ConfirmModal
        isOpen={!!recipeManagement.deleteModal} onClose={() => recipeManagement.setDeleteModal(null)} title="تأكيد حذف المعادلة"
        message="هل أنت متأكد من حذف هذه المعادلة نهائياً؟ (لن يتم خصم مواد الكيك المرتبط بها مستقبلاً)"
        confirmLabel="نعم، احذف المعادلة" processingLabel="جاري الحذف..."
        isProcessing={submitLock.isProcessing} onConfirm={recipeManagement.confirmDelete}
      />
    </div>
  );
};
