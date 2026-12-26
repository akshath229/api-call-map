import 'package:dio/dio.dart';
class PurchaseRepository {
  final Dio dio;
  PurchaseRepository(this.dio);
  Future<dynamic> placePurchase(double count) async {
    return dio.post('/orders', data: {'count': count});
  }
  Future<dynamic> loadPurchase(int id) async {
    return dio.get('/orders/$id');
  }
}
