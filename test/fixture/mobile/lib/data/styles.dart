import 'package:dio/dio.dart';
import 'package:http/http.dart' as http;

final dio = Dio();

class Order {
  final int id;
  final num price;
  Order({required this.id, required this.price});
  factory Order.fromJson(Map<String, dynamic> json) =>
      Order(id: json['id'], price: json['price'] ?? 0);
}

@RestApi()
abstract class OrderApi {
  @GET('/orders/{id}')
  Future<Order> one(@Path() int id);
}

class Styles {
  static const orders = '/orders';
  Future<void> globalDio() async => dio.post(orders, data: {'item_count': 1});
  Future<void> localDio() async {
    final d = Dio();
    await d.get('https://$host/api/orders');
  }
  Future<Order> viaHttp(int id) async {
    final res = await http.get(Uri.parse('$baseUrl/orders/$id'));
    return Order.fromJson(jsonDecode(res.body));
  }
  Future<dynamic> fetchPath(String path) async {
    final r = await dio.get(path);
    return r.data;
  }
  Future<void> viaWrapper() async => fetchPath('/orders');
  Future<void> arrays() async => dio.post(orders, data: {'item_count[]': 1});
  Future<void> spoofed() async => dio.post('/orders', data: {'_method': 'PUT'});
}
