import '../data/purchase_repository.dart';
class CheckoutPage {
  final PurchaseRepository repo;
  CheckoutPage(this.repo);
  Future<void> submit() async { await repo.placePurchase(2.5); }
}
