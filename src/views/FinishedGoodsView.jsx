import { useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { FinishedGoodCard } from './finishedGoods/FinishedGoodCard';
import { AddProductModal } from './finishedGoods/AddProductModal';
import { AddStockModal } from './finishedGoods/AddStockModal';
import { SellModal } from './finishedGoods/SellModal';
import { useFinishedGoodsManagement } from './finishedGoods/useFinishedGoodsManagement';
import { safeStr } from '../utils/format';

export const FinishedGoodsView = () => {
  const { finishedGoods, setPrintData, user, myProfile, showNotification, uploadToStorage } = useAppContext();

  const [searchTerm, setSearchTerm] = useState('');
  const fg = useFinishedGoodsManagement({ finishedGoods, user, myProfile, showNotification, uploadToStorage, setPrintData });

  const filteredGoods = finishedGoods.filter(g => safeStr(g?.name).includes(safeStr(searchTerm)) || (g?.code && safeStr(g.code).includes(safeStr(searchTerm))));

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div><h2 className="text-2xl font-bold text-gray-800">مخزن الإنتاج التام</h2><p className="text-sm text-gray-500 mt-1">منتجات جاهزة للبيع المباشر الفوري</p></div>
        <div className="flex gap-2 w-full md:w-auto">
          <div className="relative flex-1 md:w-64"><Search className="absolute right-3 top-2.5 text-gray-400" size={20} /><input type="text" placeholder="بحث بالاسم أو الكود..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} className="w-full pl-3 pr-10 py-2 border rounded-lg focus:ring-2 focus:ring-green-500 outline-none" /></div>
          <button onClick={fg.openAddModal} className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg flex items-center gap-2 shadow-sm transition-colors whitespace-nowrap"><Plus size={20} /> إضافة منتج جديد</button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
        {filteredGoods.map(item => (
          <FinishedGoodCard
            key={item.id} item={item}
            onAddStock={fg.openAddStockModal}
            onSell={fg.openSellModal}
            onDelete={fg.setDeleteFGModal}
          />
        ))}
        {filteredGoods.length === 0 && <p className="col-span-full text-center text-gray-500 py-8">المخزن التام فارغ أو لا توجد نتائج مطابقة.</p>}
      </div>

      <ConfirmModal
        isOpen={!!fg.deleteFGModal} onClose={() => fg.setDeleteFGModal(null)} title="تأكيد الحذف"
        message="هل أنت متأكد من حذف هذا المنتج نهائياً من المخزن التام؟"
        confirmLabel="نعم، احذف المنتج" processingLabel="جاري الحذف..."
        isProcessing={fg.isProcessing} onConfirm={fg.confirmDeleteFG}
      />

      <AddStockModal
        isOpen={!!fg.addStockModal} onClose={fg.closeAddStockModal} item={fg.addStockModal}
        addQty={fg.addQty} setAddQty={fg.setAddQty} isProcessing={fg.isProcessing} onSubmit={fg.confirmAddStock}
      />

      <AddProductModal
        isOpen={fg.isAddModalOpen} onClose={fg.closeAddModal} form={fg.form} setForm={fg.setForm}
        isProcessing={fg.isProcessing} isUploadingImg={fg.isUploadingImg}
        onUploadImage={fg.handleUpload} onSubmit={fg.handleAddItem}
      />

      <SellModal
        isOpen={fg.isSellModalOpen} onClose={fg.closeSellModal} item={fg.selectedItem}
        sellQty={fg.sellQty} setSellQty={fg.setSellQty} sellForm={fg.sellForm} setSellForm={fg.setSellForm}
        isProcessing={fg.isProcessing} onSubmit={fg.handleSell}
      />
    </div>
  );
};
