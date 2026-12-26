class LoadOrders extends OrdersEvent {}
class RemoveOrder extends OrdersEvent { final int id; RemoveOrder(this.id); }
class OrdersBloc extends Bloc<OrdersEvent, OrdersState> {
  final Dio dio;
  OrdersBloc(this.dio) : super(OrdersInitial()) {
    on<LoadOrders>(_onLoad);
    on<RemoveOrder>((event, emit) async {
      await dio.get('/orders/${event.id}');
    });
  }
  Future<void> _onLoad(LoadOrders event, Emitter<OrdersState> emit) async {
    await dio.get('/orders');
  }
}
