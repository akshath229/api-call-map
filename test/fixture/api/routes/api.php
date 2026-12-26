<?php
use App\Http\Controllers\OrderController;
use Illuminate\Support\Facades\Route;
Route::get('/orders', [OrderController::class, 'index']);
Route::post('/orders', [OrderController::class, 'store']);
Route::get('/orders/{id}', [OrderController::class, 'show']);
Route::post('v1/books/buy', [\App\Http\Controllers\BookController::class, 'buy']);
Route::any('v1/books/quote', [\App\Http\Controllers\BookController::class, 'quote']);
Route::post('v1/books/list', [\App\Http\Controllers\BookController::class, 'list']);
