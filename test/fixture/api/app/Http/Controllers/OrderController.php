<?php
namespace App\Http\Controllers;
use App\Http\Requests\StoreOrderRequest;
class OrderController {
    public function index() { return [['id' => 1, 'total' => 10]]; }
    public function store(StoreOrderRequest $request) { return ['id' => 1, 'total' => 10]; }
    public function show($id) { return ['id' => $id, 'total' => 10]; }
}
